"""Validate the exported snapshot as a data contract, including its provenance."""

import json
import math
from collections import Counter
from datetime import date

from .acquire import days, digest, months
from .build import SCHEMA
from .field import distance_km
from .spatial import S2_NATIVE_METRES, display_grid, seasonal_anomalies
from .weather import COLUMNS


def require(ok, message):
    if not ok:
        raise ValueError(message)


def in_range(values, low, high, name):
    require(all(v is None or (type(v) in (float,int) and math.isfinite(v) and low <= v <= high) for v in values),
            f'{name} has a nonfinite, invalid or implausible value')


def in_window(bounds, point):
    return bounds[0] <= point[0] <= bounds[2] and bounds[1] <= point[1] <= bounds[3]


def validate(out, config):
    record = json.loads((out/'provenance.json').read_text())
    require(record['schema_version'] == 1 and record['study'] == config, 'Incorrect study or schema version')
    names = set(record['exports'])
    require(names in (set(SCHEMA), set(SCHEMA)-{'chirps.json'}), 'Missing or unexpected export')
    require(set(record['schema']) == names and all(record['schema'][n] == SCHEMA[n] for n in names),
            'Units, source attribution or evidence classification mismatch')
    require({p.name for p in out.glob('*.json')} == names|{'provenance.json'}, 'Untracked data file in export directory')
    payloads = {}
    for name in sorted(names):
        info, path = record['exports'][name], out/name
        require(info['bytes'] == path.stat().st_size and info['sha256'] == digest(path), f'Checksum or byte count mismatch for {name}')
        payloads[name] = json.loads(path.read_text())
    dates = [d.isoformat() for d in days(config)]
    weather = payloads['daily.json']
    require(weather['columns'] == list(COLUMNS) and weather['time_zone'] == 'UTC', 'Incorrect daily columns or UTC alignment')
    require(weather['valid_hours_order'] == list(COLUMNS[1:7]), 'Incorrect daily counts order')
    require(weather['rain_threshold_mm'] == config['rain_threshold_mm'], 'Rain threshold drift')
    require([r[0] for r in weather['rows']] == dates, 'Missing or duplicate daily weather date')
    missing_weather, last_wet = Counter(), None
    for row in weather['rows']:
        require(len(row) == len(COLUMNS) and len(row[-1]) == 6, 'Incomplete daily weather record')
        for i, (low, high) in enumerate([(-70,60),(0,100),(0,100),(0,500),(0,1),(0,25)]):
            val, count = row[i+1], row[-1][i]
            in_range([val],low,high,COLUMNS[i+1])
            require(type(count) is int and 0 <= count <= 24, 'Invalid daily sample count')
            require((val is None) == (count < (24 if i==3 else 18)), 'Missingness does not match the sample count')
            missing_weather[COLUMNS[i+1]] += int(val is None)
        day = date.fromisoformat(row[0])
        if row[4] is None:
            last_wet = None
        elif row[4] >= config['rain_threshold_mm']:
            last_wet = day
        require(row[7] == (None if last_wet is None else (day-last_wet).days), 'Rain-free day count is not anchored to known rain')
    for model, centre in weather['grid_centres_lon_lat'].items():
        require(len(centre)==2 and 18 < centre[0] < 20 and -35 < centre[1] < -33, f'Invalid native cell for {model}')
    require(set(weather['grid_centres_lon_lat']) == {'era5','era5_land'}, 'Unexpected climate data source')
    require(not missing_weather or max(missing_weather.values()) < .1*len(dates), 'Weather coverage below 90%')
    require(record['source_info']['era5']['native_degrees'] == .25 and record['source_info']['era5_land']['native_degrees'] == .1,
            'Do not represent reanalysis on the fine terrain grid')

    vegetation, terrain = (payloads[n] for n in ('vegetation.json','terrain.json'))
    for label, payload in [('vegetation',vegetation),('terrain',terrain)]:
        require(payload['grid'] == display_grid(config['bounds'],config[f'{label}_grid']), f'{label} grid does not match configured bounds or sample support')
        require(payload['grid']['crs'] == 'EPSG:4326' and min(payload['grid']['cell_size_approx_m']) > 100, 'Unsupported grid reference or misleading resolution')
    require(vegetation['source_pixels_m'] == S2_NATIVE_METRES, 'Misstated Sentinel-2 native spatial resolution')
    require(record['source_info']['worldcover']['native_resolution_m'] == 10 and record['source_info']['dem']['native_resolution_m'] == 30,
            'Unexpected land cover or terrain resolution')
    require([r['month'] for r in vegetation['rows']] == months(config), 'Missing or duplicate Sentinel-2 calendar month')
    listing = record['sentinel_scenes']
    scenes = {s['id']: s for s in listing}
    require(len(scenes)==len(listing), 'Duplicate scene ID in provenance')
    for item in listing:
        require(item['date'][:7]==item['month'] and item['time_utc'][:10]==item['date'] and item['time_utc'].endswith('Z'),
                'Calendar month or UTC acquisition mismatch')
        require(item['clear_fraction'] >= config['min_scene_clear_fraction'], 'A cloud-rejected or insufficient scene contributed data')
        require(set(item['assets'])==set(S2_NATIVE_METRES), 'Missing Sentinel-2 bands or cloud layer')
        require(all(a['resolution_m']==S2_NATIVE_METRES[k] for k,a in item['assets'].items()), 'Sentinel-2 asset resolution mismatch')
        require(all('?' not in a['url'] for a in item['assets'].values()), 'Temporary access URL leaked into the public manifest')
        if item['collection']=='planetary-computer-sentinel-2-l2a':
            require(item['access']=='public_asset_signing' and len(item['calibration_sha256'])==64 and item['calibration_source'].endswith('.xml'),
                    'Alternate scenes need their published SAFE calibration evidence')
    missing_indices = Counter()
    size = math.prod(config['vegetation_grid'])
    seen_scene_ids = []
    for row in vegetation['rows']:
        valid = row['valid_scene_count']
        require(len(valid)==size, 'Wrong vegetation row size')
        available = [scenes[id_] for id_ in row['scene_ids']]
        require(len({s['date'] for s in available})==len(available) <= config['max_scenes_per_month']
                and all(s['month']==row['month'] for s in available), 'Temporal leakage or duplicate acquisition day')
        seen_scene_ids.extend(row['scene_ids'])
        in_range(row['max_clear_fraction'],0,1,'Scene clear fraction')
        require(len(row['max_clear_fraction'])==size, 'Missing clear fraction flags')
        require(all(type(n) is int and 0 <= n <= len(available) for n in valid), 'Invalid count of source scenes')
        require(all(not n or q >= config['min_cell_clear_fraction']-0.001 for n,q in zip(valid,row['max_clear_fraction'])),
                'Low-quality cell contributed an index')
        for name in ('ndvi','ndmi'):
            in_range(row[name],-1,1,name)
            require(len(row[name])==size and all((v is None)==(n==0) for v,n in zip(row[name],valid)), 'An index escaped its mask or is absent without a flag')
            missing_indices[name] += sum(v is None for v in row[name])
    require(sorted(seen_scene_ids)==sorted(scenes), 'Scene provenance is inconsistent with monthly usage')
    require(sum(bool(r['scene_ids']) for r in vegetation['rows']) >= .75*len(vegetation['rows']), 'Too few optical months to form a seasonal series')
    reproduced = [dict(r) for r in vegetation['rows']]
    seasonal_anomalies(reproduced)
    require(reproduced==vegetation['rows'], 'Seasonal anomalies do not equal the leave-one-year-out reconstruction')

    for name, low, high in [('elevation_m',-20,2500),('slope_deg',0,90),('aspect_deg',0,359.9999),
                            ('vegetation_cover_2021',0,1),('shrubland_cover_2021',0,1),('cropland_cover_2021',0,1),('worldcover_valid_fraction',0,1)]:
        require(len(terrain[name])==math.prod(config['terrain_grid']), f'Wrong terrain dimensions for {name}')
        in_range(terrain[name],low,high,name)
    for overall,shrubs,crops in zip(terrain['vegetation_cover_2021'],terrain['shrubland_cover_2021'],terrain['cropland_cover_2021']):
        require((overall is None and shrubs is None and crops is None) or
                (overall is not None and shrubs is not None and crops is not None and shrubs+crops <= overall+.00011),
                'Land-cover fractions exceed the vegetation total or carry conflicting missing flags')

    field = payloads['field.json']
    observations = field['observations']
    require(field['evidence_type']=='direct_observation' and field['units']=='% dry mass', 'Field observations or units are mislabelled')
    require(len({r['id'] for r in observations})==len(observations), 'Duplicate field sample ID')
    require(len(observations)==field['study_region_including_window']['records'], 'Field inventory count mismatch')
    overlap = 0
    for row in observations:
        require(set(row)=={'id','site','position','scope','distance_km','date','sample_time','lfmc_pct_dry_mass','taxon',
                           'functional_type','land_cover','protocol','sample_kind','flag','isolated'}, 'Field record contains unapproved fields')
        in_range([row['lfmc_pct_dry_mass']],0,1000,'observed LFMC (%)')
        require(row['lfmc_pct_dry_mass'] is not None and len(row['position'])==2, 'Invalid dry-mass observation')
        inside = in_window(config['bounds'],row['position'])
        require((row['scope']=='window')==inside and (inside or distance_km(field['radius_origin_lon_lat'],row['position']) <= config['field_radius_km']+.001),
                'Field sample outside its declared geographic scope')
        require(date.fromisoformat(row['date']).isoformat()==row['date'], 'Invalid field date')
        overlap += int(config['start'] <= row['date'] <= config['end'])
    require(overlap==field['in_export_period']['records'], 'Field temporal overlap metadata mismatch')
    require(not any('fuel_moisture' in col or 'lfmc' in col for col in weather['columns']), 'Modelled values mixed into the measurement namespace')
    if 'chirps.json' in payloads:
        rain = payloads['chirps.json']
        require(rain['native_degrees']==.05 and [r[0] for r in rain['rows']]==dates and rain['bounds']==config['bounds'],
                'CHIRPS grid, date alignment, or spatial support mismatch')
        require(rain['columns']==['date','precipitation_mm'], 'CHIRPS unit declaration mismatch')
        in_range([r[1] for r in rain['rows']],0,500,'CHIRPS precipitation')
    return {'days':len(dates),'missing_weather_values':dict(missing_weather),
            'months':len(vegetation['rows']),'months_with_optical_data':sum(bool(r['scene_ids']) for r in vegetation['rows']),
            'scenes':len(listing),'collections':dict(Counter(s['collection'] for s in listing)),
            'missing_index_cells':dict(missing_indices),'total_cell_months':size*len(vegetation['rows']),
            'weather_grid_centres':weather['grid_centres_lon_lat'], 'field_window':field['study_window']['records'],
            'field_region':len(observations),'field_overlap':overlap,
            'chirps_available_days':sum(r[1] is not None for r in payloads.get('chirps.json',{}).get('rows',[])),
            'bytes':{f: (out/f).stat().st_size for f in (*sorted(names),'provenance.json')}}
