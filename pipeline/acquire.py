"""Public HTTP inputs and a local cache. No tokens or signed URLs."""

import calendar
import hashlib
import json
import shutil
import time
from datetime import date, timedelta
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

STAC = 'https://earth-search.aws.element84.com/v1'
OPEN_METEO = 'https://archive-api.open-meteo.com/v1/archive'
LFMC = 'https://ndownloader.figshare.com/files/45049786'
WORLDCOVER = 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/'
DEM = 'https://copernicus-dem-30m.s3.amazonaws.com/'
S2_COLLECTIONS = ('sentinel-2-c1-l2a', 'sentinel-2-l2a')
BANDS = ('red', 'nir08', 'swir16', 'scl')
WEATHER = {
    'era5_land': {'temperature_2m': '°C', 'relative_humidity_2m': '%',
                  'soil_moisture_0_to_7cm': 'm³/m³'},
    'era5': {'wind_speed_10m': 'm/s', 'precipitation': 'mm'},
}


def load_config(path):
    config = json.loads(Path(path).read_text())
    west, south, east, north = config['bounds']
    lon, lat = config['weather_point']
    if not (16 < west < east < 33 and -35 < south < north < -22):
        raise ValueError('Expected ordered lon/lat bounds inside South Africa')
    if not (west <= lon <= east and south <= lat <= north):
        raise ValueError('Weather coordinate lies outside the study window')
    start, end = [date.fromisoformat(config[key]) for key in ('start', 'end')]
    if start > end or start.day != 1 or end.day != calendar.monthrange(end.year, end.month)[1]:
        raise ValueError('Configure complete calendar months in ascending order')
    if any(not isinstance(n, int) or n < 1 or n > 120 for k in ('vegetation_grid', 'terrain_grid') for n in config[k]):
        raise ValueError('Invalid spatial grid dimensions')
    for k in ('min_cell_clear_fraction', 'min_scene_clear_fraction'):
        if not 0 < config[k] <= 1:
            raise ValueError(f'Invalid fraction {k}')
    return config


def days(config):
    start, end = [date.fromisoformat(config[key]) for key in ('start', 'end')]
    return [start + timedelta(days=n) for n in range((end-start).days+1)]


def months(config):
    return [d.isoformat()[:7] for d in days(config) if d.day == 1]


def download(url, path):
    if path.exists() and path.stat().st_size:
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + '.part')
    for attempt in range(3):
        try:
            request = Request(url, headers={'User-Agent': 'ForestBeforeFire/1.0'})
            with urlopen(request, timeout=70) as response, temporary.open('wb') as output:
                shutil.copyfileobj(response, output)
            temporary.replace(path)
            return path
        except (URLError, TimeoutError, OSError) as exc:
            if attempt == 2 or (isinstance(exc, HTTPError) and 400 <= exc.code < 500 and exc.code != 429):
                raise
            time.sleep(2 ** attempt)
    raise RuntimeError(f'Could not download {url}')


def digest(path):
    with path.open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def cached_json(url, cache, prefix):
    name = hashlib.sha256(url.encode()).hexdigest()[:16]
    path = download(url, cache / f'{prefix}-{name}.json')
    return json.loads(path.read_text()), path


def weather_url(config, model, start, end):
    lon, lat = config['weather_point']
    return f'{OPEN_METEO}?' + urlencode({
        'latitude': lat, 'longitude': lon, 'start_date': start, 'end_date': end,
        'hourly': ','.join(WEATHER[model]), 'models': model, 'timezone': 'GMT',
        'wind_speed_unit': 'ms', 'elevation': 'nan', 'cell_selection': 'nearest',
    })


def scene_metadata(item, month, collection):
    props = item['properties']
    assets = {}
    for name in BANDS:
        asset = item['assets'][name]
        info, = asset['raster:bands']
        assets[name] = {'url': asset['href'], 'resolution_m': info['spatial_resolution'],
                        'nodata': info['nodata'], 'scale': info.get('scale'), 'offset': info.get('offset')}
    return {'id': item['id'], 'month': month, 'date': props['datetime'][:10],
            'time_utc': props['datetime'], 'collection': collection, 'cloud': props.get('eo:cloud_cover', 100),
            'baseline': props.get('s2:processing_baseline'), 'assets': assets}


def scenes(config, month, collection, cache):
    year, n = map(int, month.split('-'))
    last = calendar.monthrange(year, n)[1]
    query = urlencode({'bbox': ','.join(map(str, config['bounds'])), 'collections': collection,
                       'datetime': f'{month}-01T00:00:00Z/{month}-{last}T23:59:59Z', 'limit': 100})
    url = f'{STAC}/search?{query}'
    items = []
    while url:
        data, _ = cached_json(url, cache, f'stac-{month}')
        items.extend(data['features'])
        url = next((link['href'] for link in data.get('links', []) if link['rel'] == 'next'), None)
    tile = config['sentinel_tile']
    valid = [item for item in items if f'_{tile}_' in item['id'] or f'_T{tile}_' in item['id']]
    found = [scene_metadata(item, month, collection) for item in valid]
    return sorted(found, key=lambda a: (a['cloud'], a['date'], a['id']))
