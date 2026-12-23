"""Match previously published Jonkershoek sample dates to past-only predictors."""

import argparse
import json
import math
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path
from statistics import mean
from threading import Lock
from urllib.parse import urlencode

import numpy as np
import rasterio
from rasterio.enums import Resampling

from .acquire import PC_STAC, S2_COLLECTIONS, WEATHER, cached_json, scenes, signed_url, weather_url
from .build import canonical
from .rainfall import chirps
from .spatial import HTTP, reflectance, scene_indices, window
from .weather import aggregate, read_weather

LOOKBACK = 30
OPTICAL_DAYS = 10
SQUARE_METRES = 300
MIN_CLEAR = .60
LANDSAT_QA_BAD = sum(1 << bit for bit in (0, 1, 2, 3, 4, 5, 7))
CATALOG_LOCK = Lock()


def previous_intervals(dates):
    intervals = []
    for day in sorted(set(dates)):
        start = day-timedelta(days=LOOKBACK)
        if intervals and start <= intervals[-1][1]+timedelta(days=1):
            intervals[-1] = (intervals[-1][0], day)
        else:
            intervals.append((start, day))
    return intervals


def antecedent(series, target, threshold=2):
    values = [series.get((target-timedelta(days=n)).isoformat()) for n in range(1, LOOKBACK+1)]
    since = None
    for n, value in enumerate(values, 1):
        if value is None:
            break
        if value >= threshold:
            since = n
            break
    return {f'rain_{n}d_mm': round(sum(values[:n]), 3) if None not in values[:n] else None for n in (7,14,30)} | {
        'days_since_2mm_rain': since, 'rain_window_censored': since is None,
    }


def recover_weather(dates, position, cache):
    cfg = {'weather_point': position}
    all_data, coverage, urls = {}, {}, []
    for start, end in previous_intervals(dates):
        values = {}
        for model in WEATHER:
            url = weather_url(cfg, model, start, end)
            source, _ = cached_json(url, cache, model)
            centre = [round(source[k], 5) for k in ('longitude','latitude')]
            if model in coverage and centre != coverage[model]:
                raise ValueError(f'Native cell changed for {model}')
            coverage[model] = centre
            values.update(read_weather(source, model, start, end))
            urls.append(url)
        for index in range((end-start).days):
            day = start+timedelta(days=index)
            row, _ = aggregate(values, day, None, 2)
            all_data[row[0]] = row
    rain = {key:row[4] for key,row in all_data.items()}
    results = {}
    for day in dates:
        prev = all_data[(day-timedelta(days=1)).isoformat()]
        week_vpd = [all_data[(day-timedelta(days=n)).isoformat()][6] for n in range(1,8)]
        results[day.isoformat()] = {'previous_day': prev[0], 'temperature_c': prev[1], 'relative_humidity_pct': prev[2],
            'soil_water_0_7cm_m3_m3': prev[5], 'vpd_kpa': prev[6],
            'vpd_7d_mean_kpa': round(mean(week_vpd),3) if None not in week_vpd else None,
            'era5_rain': antecedent(rain,day)}
    return results, coverage, urls


def recover_chirps(dates, position, cache):
    west, south = [round(math.floor(n/.05)*.05,3) for n in position]
    # One native cell, centred over the actual field coordinate, for a 15-month span.
    cfg = {'bounds':[west,south,round(west+.05,3),round(south+.05,3)],
           'start':(min(dates)-timedelta(days=LOOKBACK)).isoformat(), 'end':(max(dates)-timedelta(days=1)).isoformat()}
    result = chirps(cfg,cache)
    return {d.isoformat(): antecedent(dict(result['rows']),d) for d in dates}, cfg['bounds'], result['request']


def recent(candidate_day, sample_day):
    return 1 <= (sample_day-date.fromisoformat(candidate_day)).days <= OPTICAL_DAYS


def landsat_mask(pixel, saturation):
    finite = np.isfinite(pixel) & np.isfinite(saturation)
    flags = np.nan_to_num(pixel,nan=1).astype(np.uint16)
    return finite & ((flags & LANDSAT_QA_BAD)==0) & (saturation==0)


def landsat_items(day, position, cache):
    query = urlencode({'collections':'landsat-c2-l2', 'limit':30,
                       'bbox':','.join(map(str,bounds_at(position,150))),
                       'datetime':f'{day-timedelta(days=OPTICAL_DAYS)}T00:00:00Z/{day-timedelta(days=1)}T23:59:59Z'})
    page, _ = cached_json(f'{PC_STAC}/search?{query}',cache,'landsat')
    return [f for f in page['features'] if f['properties'].get('platform')=='landsat-8']


def bounds_at(position, margin):
    lon, lat = position
    a = margin/(111320*math.cos(math.radians(lat)))
    b = margin/110900
    return [lon-a,lat-b,lon+a,lat+b]


def optical_window(scene, position, sensor):
    metres = 20 if sensor=='sentinel2' else 30
    side = SQUARE_METRES//metres
    pad = 1  # Read the surrounding pixels before evaluating the Sentinel cloud buffer.
    bounds = bounds_at(position,SQUARE_METRES/2+pad*metres)
    shape = (side+2*pad,side+2*pad)
    with rasterio.Env(**HTTP):
        if sensor=='sentinel2':
            bands = {}
            for name, asset in scene['assets'].items():
                url = signed_url(asset['url']) if scene['access']=='public_asset_signing' else asset['url']
                mat = window(url,bounds,shape,asset['nodata'],Resampling.average if name=='red' else Resampling.nearest)
                bands[name] = mat if name=='scl' else reflectance(mat,asset,name)
            valid,ndvi,ndmi = scene_indices(bands)
        else:
            mats = {name:window(signed_url(scene['assets'][name]['href']),bounds,shape,0 if name in ('red','nir08','swir16') else None,
                                Resampling.nearest) for name in ('red','nir08','swir16','qa_pixel','qa_radsat')}
            red,nir,swir = [mats[k]*.0000275-.2 for k in ('red','nir08','swir16')]
            valid = landsat_mask(mats['qa_pixel'],mats['qa_radsat']) & ((nir+red)>.01) & ((nir+swir)>.01)
            for band in (red,nir,swir):
                valid &= np.isfinite(band) & (band>=0) & (band<=1.3)
            ndvi=np.divide(nir-red,nir+red,out=np.full_like(nir,np.nan),where=valid)
            ndmi=np.divide(nir-swir,nir+swir,out=np.full_like(nir,np.nan),where=valid)
    selection = slice(pad,-pad),slice(pad,-pad)
    fraction = float(valid[selection].mean())
    return {'clear_fraction':round(fraction,3), 'ndvi':round(float(np.nanmedian(ndvi[selection])),4) if fraction>=MIN_CLEAR else None,
            'ndmi':round(float(np.nanmedian(ndmi[selection])),4) if fraction>=MIN_CLEAR else None}


def candidates(day, position, sensor, cache):
    if sensor=='landsat8':
        result = landsat_items(day,position,cache)
        return [{'id':f['id'],'date':f['properties']['datetime'][:10],'collection':'landsat-c2-l2',
                 'assets':f['assets']} for f in result]
    months = sorted({(day-timedelta(days=n)).isoformat()[:7] for n in range(1,OPTICAL_DAYS+1)})
    cfg = {'bounds':bounds_at(position,150),'sentinel_tile':'34HCH'}
    # Only consistent reprocessed products are eligible. Capture the dated catalogue in the cache.
    return [s for month in months for collection in S2_COLLECTIONS for s in scenes(cfg,month,collection,cache)]


def optical_match(day, position, sensor, cache):
    tested, used_dates = [], set()
    with CATALOG_LOCK:
        ranked = sorted(candidates(day,position,sensor,cache),key=lambda s:(-date.fromisoformat(s['date']).toordinal(),
                                                                          s['collection']!=S2_COLLECTIONS[0],s['id']))
    for scene in ranked:
        if not recent(scene['date'],day) or scene['date'] in used_dates:
            continue
        used_dates.add(scene['date'])
        try:
            result = optical_window(scene,position,sensor)
        except (OSError, RuntimeError, ValueError, rasterio.errors.RasterioError):
            tested.append({'id':scene['id'],'date':scene['date'],'status':'read_failed'})
        else:
            tested.append({'id':scene['id'],'date':scene['date'],'clear_fraction':result['clear_fraction'],
                           'status':'used' if result['ndvi'] is not None else 'quality_rejected'})
            if result['ndvi'] is not None:
                assets = ({name:a['url'] for name,a in scene['assets'].items()} if sensor=='sentinel2' else
                          {n:scene['assets'][n]['href'] for n in ('red','nir08','swir16','qa_pixel','qa_radsat')})
                return {'match': {**result,'id':scene['id'],'date':scene['date'],'collection':scene['collection'],
                    'lag_days':(day-date.fromisoformat(scene['date'])).days,'assets':assets,
                    'calibration_source':scene.get('calibration_source')},'attempts':tested}
        if len(tested)>=3:
            break
    return {'match':None,'attempts':tested}


def recover(field, cache):
    measurements = [r for r in field['observations'] if r['scope']=='window']
    points = {tuple(r['position']) for r in measurements}
    if len(points)!=1:
        raise ValueError('This focused reconstruction expects the published single plot coordinate')
    position = list(next(iter(points)))
    dates = sorted({date.fromisoformat(r['date']) for r in measurements})
    cache.mkdir(parents=True,exist_ok=True)
    with ThreadPoolExecutor(max_workers=5) as pool:
        wind = pool.submit(recover_weather,dates,position,cache)
        precipitation = pool.submit(recover_chirps,dates,position,cache)
        optical = {(day,sensor):pool.submit(optical_match,day,position,sensor,cache)
                   for day in dates for sensor in ('sentinel2','landsat8')}
        weather,centres,weather_urls = wind.result()
        rain,bounds,rain_url = precipitation.result()
        events = [{'sample_date':d.isoformat(),'weather':weather[d.isoformat()],'chirps_rain':rain[d.isoformat()],
                   **{s:optical[(d,s)].result() for s in ('sentinel2','landsat8')}} for d in dates]
    return {'schema_version':1,'position_lon_lat':position,'site':measurements[0]['site'],'protocol':field['regional_protocols'],
            'constraints':{'optical_max_lag_days':OPTICAL_DAYS,'optical_min_clear_fraction':MIN_CLEAR,'square_m':SQUARE_METRES,
                           'weather_lookback_calendar_days':LOOKBACK,'sampling_day_excluded':True,'rain_threshold_mm':2},
            'field_observations':[{'id':r['id'],'sample_date':r['date'],'taxon':r['taxon'],'functional_type':r['functional_type'],
                                   'lfmc_pct_dry_mass':r['lfmc_pct_dry_mass'],'isolated':r['isolated']} for r in measurements],
            'events':events,'sources':{'reanalysis_urls':weather_urls,'grid_centres_lon_lat':centres,'chirps_request':rain_url,
                                      'chirps_cell_bounds':bounds,'sentinel2':S2_COLLECTIONS,'landsat8':'Landsat 8 Collection 2 Level-2 L2SP or L2SR'}}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--cache',type=Path,default=Path('.forest-cache/historical'))
    p.add_argument('--field',type=Path,default=Path('public/data/field.json'))
    p.add_argument('--out',type=Path,default=Path('public/data/model/historical-match.json'))
    args=p.parse_args()
    result=recover(json.loads(args.field.read_text()),args.cache)
    args.out.parent.mkdir(parents=True,exist_ok=True)
    args.out.write_bytes(canonical(result))
    for name in ('sentinel2','landsat8'):
        print(name,sum(e[name]['match'] is not None for e in result['events']),'matched dates')
    print(len(result['events']),'sampling dates,',len(result['field_observations']),'sample means')
