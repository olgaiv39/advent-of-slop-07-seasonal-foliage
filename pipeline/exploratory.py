"""One fixed, single-site, climate-only comparison with rolling chronological fits."""

import argparse
import json
import math
from datetime import date
from pathlib import Path
from statistics import mean

import numpy as np

from .build import canonical

GUILD = 'Leucadendron spp., Protea spp.'
FEATURES = ('log1p_chirps_rain_14d_mm', 'previous_7d_mean_vpd_kpa')
FIRST_TEST = '2017-08-07'
RIDGE_PENALTY = 4.


def austral_season(day):
    return ('summer','autumn','winter','spring')[(date.fromisoformat(day).month % 12)//3]


def event_features(event):
    rain = event['chirps_rain']['rain_14d_mm']
    vpd = event['weather']['vpd_7d_mean_kpa']
    if rain is None or vpd is None:
        return None
    return [math.log1p(rain),vpd]


def comparison(train, row):
    if not train or max(r['sample_date'] for r in train)>=row['sample_date']:
        raise ValueError('A held-out sampling date entered training')
    target = np.array([r['lfmc_pct_dry_mass'] for r in train],dtype=float)
    predictors = np.array([r['features'] for r in train],dtype=float)
    centre,spread = predictors.mean(axis=0),predictors.std(axis=0)
    spread[spread==0]=1
    scaled = (predictors-centre)/spread
    target_mean = float(target.mean())
    beta = np.linalg.solve(scaled.T@scaled+RIDGE_PENALTY*np.eye(len(FEATURES)), scaled.T@(target-target_mean))
    season = austral_season(row['sample_date'])
    neighbours = [r['lfmc_pct_dry_mass'] for r in train if austral_season(r['sample_date'])==season]
    return {'train_dates':[r['sample_date'] for r in train], 'sample_date':row['sample_date'],
            'isolated':row['isolated'],'actual':row['lfmc_pct_dry_mass'],
            'same_season_train_count':len(neighbours),'seasonal_fallback_to_mean':len(neighbours)<2,
            'train_mean':round(target_mean,6),'seasonal':round(mean(neighbours) if len(neighbours)>=2 else target_mean,6),
            'ridge':round(float(target_mean+((np.array(row['features'])-centre)/spread)@beta),6)}


def metrics(predictions):
    if not predictions:
        return None
    out = {}
    for model in ('train_mean','seasonal','ridge'):
        errors = [abs(p[model]-p['actual']) for p in predictions]
        out[model] = {'mae_pct_points':round(mean(errors),3),'rmse_pct_points':round(math.sqrt(mean(e*e for e in errors)),3)}
    return out


def rolling(rows):
    dates = [r['sample_date'] for r in rows]
    if len(dates)!=len(set(dates)):
        raise ValueError('Expected one published response mean per guild and date')
    if len(dates)<12 or sum(d<FIRST_TEST for d in dates)<6 or sum(d>=FIRST_TEST for d in dates)<6:
        return []
    return [comparison([x for x in rows if x['sample_date']<r['sample_date']],r) for r in rows if r['sample_date']>=FIRST_TEST]


def audit(snapshot):
    events = {e['sample_date']:e for e in snapshot['events']}
    if len(events)!=len(snapshot['events']):
        raise ValueError('Duplicate historical sampling date')
    records = snapshot['field_observations']
    if len({r['id'] for r in records})!=len(records):
        raise ValueError('Duplicate field record ID')
    for day,e in events.items():
        if e['weather']['previous_day']>=day:
            raise ValueError('Future or same-day weather in the historical match')
        for sensor in ('sentinel2','landsat8'):
            match=e[sensor]['match']
            if match and (match['date']>=day or match['lag_days']!=(date.fromisoformat(day)-date.fromisoformat(match['date'])).days or
                          not 1<=match['lag_days']<=snapshot['constraints']['optical_max_lag_days'] or
                          match['clear_fraction']<snapshot['constraints']['optical_min_clear_fraction']):
                raise ValueError('Temporal or quality leakage in optical pairs')
    usable = [r for r in records if event_features(events[r['sample_date']]) is not None]
    base = sorted(({**r,'features':event_features(events[r['sample_date']])} for r in usable if r['taxon']==GUILD),key=lambda r:r['sample_date'])
    screened = [r for r in base if r['isolated'] is False]
    predictions, all_predictions = rolling(screened),rolling(base)
    common = {r['sample_date'] for r in predictions}
    complete_optical = [r for r in usable if any(events[r['sample_date']][sensor]['match'] is not None for sensor in ('sentinel2','landsat8'))]
    return {
        'classification':'single_site_exploratory_field_model',
        'match_summary': {'sample_means':len(records),'unique_dates':len(events),'isolated':sum(r['isolated'] is True for r in records),
            'weather_matched_means':len(usable),'weather_matched_dates':len({r['sample_date'] for r in usable}),
            'weather_matched_non_isolated_means':sum(r['isolated'] is False for r in usable),
            'weather_matched_non_isolated_dates':len({r['sample_date'] for r in usable if r['isolated'] is False}),
            'sentinel2_dates':sum(e['sentinel2']['match'] is not None for e in events.values()),
            'landsat8_dates':sum(e['landsat8']['match'] is not None for e in events.values()),
            'weather_and_optical_means':len(complete_optical),'weather_and_optical_dates':len({r['sample_date'] for r in complete_optical}),
            'weather_and_optical_non_isolated_means':sum(r['isolated'] is False for r in complete_optical)},
        'modelling':{'guild':GUILD,'fields':FEATURES,'ridge_alpha':RIDGE_PENALTY,'first_test_date':FIRST_TEST,
            'design':'one mean per date, expanding-window chronological folds; training-only scaling; mean of same austral season if at least two training dates, otherwise training mean',
            'optical_model':'insufficient matched dates','nonlinear_model':'omitted because of small independent date count',
            'guild_means':len(base),'eligible_non_isolated_means':len(screened),'heldout_dates':len(predictions),
            'metrics_excluding_isolated':metrics(predictions),'predictions_excluding_isolated':predictions,
            'predictions_including_isolated':all_predictions,'metrics_including_isolated_all_dates':metrics(all_predictions),
            'metrics_including_isolated_common_dates':metrics([r for r in all_predictions if r['sample_date'] in common])},
    }


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--match',type=Path,default=Path('public/data/model/historical-match.json'))
    parser.add_argument('--out',type=Path,default=Path('public/data/model/exploratory-ml.json'))
    parser.add_argument('--check',action='store_true')
    args=parser.parse_args()
    report=audit(json.loads(args.match.read_text()))
    output=canonical(report)
    if args.check:
        if output!=args.out.read_bytes():raise SystemExit('Exploratory results differ from the committed evaluation')
    else:
        args.out.write_bytes(output)
    print(json.dumps({**report['match_summary'], **{k:v for k,v in report['modelling'].items() if k.startswith('metrics_') or k=='heldout_dates'}}))
