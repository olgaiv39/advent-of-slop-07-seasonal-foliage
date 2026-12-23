"""Range-read public COGs and aggregate to explicitly georeferenced display cells."""

import json
import math
import warnings
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.merge import merge
from rasterio.transform import from_bounds
from rasterio.vrt import WarpedVRT

from .acquire import DEM, S2_COLLECTIONS, WORLDCOVER, months, scenes, signed_url

CRS = 'EPSG:4326'
S2_NATIVE_METRES = {'red': 10, 'nir08': 20, 'swir16': 20, 'scl': 20}
HTTP = {'GDAL_DISABLE_READDIR_ON_OPEN': 'EMPTY_DIR', 'GDAL_HTTP_TIMEOUT': '55',
        'GDAL_HTTP_MAX_RETRY': '2', 'CPL_VSIL_CURL_ALLOWED_EXTENSIONS': '.tif',
        'GDAL_HTTP_MERGE_CONSECUTIVE_RANGES': 'YES', 'CPL_VSIL_CURL_CACHE_SIZE': 32000000}
VEGETATED = (10, 20, 30, 40, 90, 95, 100)
LAND_CLASSES = (10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100)


def size_m(bounds):
    west, south, east, north = bounds
    return (111320*(east-west)*math.cos(math.radians((south+north)/2)), 110900*(north-south))


def raster_shape(bounds, grid, metres):
    cols, rows = grid
    width_m, height_m = size_m(bounds)
    return max(1, round(width_m/(cols*metres)))*cols, max(1, round(height_m/(rows*metres)))*rows


def display_grid(bounds, grid):
    return {'bounds': bounds, 'crs': CRS, 'shape_rows_cols': grid[::-1],
            'order': 'row-major, northwest origin, north-to-south rows',
            'cell_size_approx_m': [round(m/n) for m, n in zip(size_m(bounds), grid)]}


def window(uri, bounds, shape, nodata, method):
    width, height = shape
    with rasterio.open(uri) as source, WarpedVRT(
        source, crs=CRS, transform=from_bounds(*bounds, width, height), width=width,
        height=height, src_nodata=nodata, nodata=np.nan, dtype='float32', resampling=method,
    ) as view:
        return view.read(1)


def blocked(matrix, grid):
    cols, rows = grid
    return matrix.reshape(rows, matrix.shape[0]//rows, cols, matrix.shape[1]//cols).transpose(0, 2, 1, 3).reshape(rows*cols, -1)


def scl_mask(scl):
    contaminated = np.isin(scl, [3, 8, 9, 10, 11])
    padded = np.pad(contaminated, 1)
    expanded = np.zeros_like(contaminated)
    h, w = scl.shape
    for r in range(3):
        for c in range(3):
            expanded |= padded[r:r+h, c:c+w]
    return np.isin(scl, [4, 5]) & ~expanded


def reflectance(values, asset, name):
    if asset['resolution_m'] != S2_NATIVE_METRES[name] or asset['scale'] != 0.0001 or asset['offset'] not in (0, -0.1):
        raise ValueError(f'Unsupported Sentinel-2 calibration for {name}: {asset}')
    return values.astype(np.float32) * asset['scale'] + asset['offset']


def scene_indices(bands):
    red, nir, swir = (bands[k] for k in ('red', 'nir08', 'swir16'))
    clear = scl_mask(bands['scl'])
    valid = clear & (nir+red > .01) & (nir+swir > .01)
    for band in (red, nir, swir):
        valid &= np.isfinite(band) & (band >= 0) & (band <= 1.3)
    return valid, np.divide(nir-red, nir+red, out=np.full_like(nir, np.nan), where=valid), \
        np.divide(nir-swir, nir+swir, out=np.full_like(nir, np.nan), where=valid)


def numbers(vector, precision):
    return [round(float(v), precision) if np.isfinite(v) else None for v in vector]


def scene_cells(scene, config, cache):
    path = cache / f"cells-{scene['id']}.json"
    if path.exists():
        return json.loads(path.read_text())
    bounds = config['bounds']
    grid = config['vegetation_grid']
    shape = raster_shape(bounds, grid, 20)
    bands = {}
    with rasterio.Env(**HTTP):
        for name, asset in scene['assets'].items():
            method = Resampling.average if name == 'red' else Resampling.nearest
            if scene['access'] == 'public_asset_signing':
                try:
                    data = window(signed_url(asset['url']), bounds, shape, asset['nodata'], method)
                except Exception:
                    raise RuntimeError(f"Could not range-read {name} in public scene {scene['id']}") from None
            else:
                data = window(asset['url'], bounds, shape, asset['nodata'], method)
            bands[name] = data if name == 'scl' else reflectance(data, asset, name)
    valid, ndvi, ndmi = scene_indices(bands)
    coverage = blocked(valid, grid).mean(axis=1)
    acceptable = coverage >= config['min_cell_clear_fraction']
    output = {'clear': round(float(valid.mean()), 5), 'fraction': numbers(coverage, 3)}
    for name, index in (('ndvi', ndvi), ('ndmi', ndmi)):
        column = np.full(len(coverage), np.nan)
        column[acceptable] = np.nanmedian(blocked(index, grid)[acceptable], axis=1)
        output[name] = numbers(column, 4)
    path.write_text(json.dumps(output, separators=(',', ':'), allow_nan=False))
    return output


def monthly(config, month, cache, pinned):
    chosen, rasters, attempted, used_days = [], [], [], set()
    for collection in S2_COLLECTIONS:
        if pinned is not None:
            candidates = [s for s in pinned if s['collection'] == collection]
        else:
            candidates = scenes(config, month, collection, cache)
        for scene in candidates[:5] if pinned is None else candidates:
            if scene['date'] in used_days:
                continue
            data = scene_cells(scene, config, cache)
            used_days.add(scene['date'])
            eligible = data['clear'] >= config['min_scene_clear_fraction']
            if pinned is not None and not eligible:
                raise ValueError(f"Pinned scene {scene['id']} no longer passes quality checks")
            attempted.append({'id': scene['id'], 'collection': collection, 'date': scene['date'],
                              'clear_fraction': data['clear'], 'retained': eligible})
            if eligible:
                chosen.append({**scene, 'clear_fraction': data['clear']})
                rasters.append(data)
            if len(chosen) == config['max_scenes_per_month']:
                break
        if len(chosen) == config['max_scenes_per_month']:
            break
    size = math.prod(config['vegetation_grid'])
    row = {'month': month, 'scene_ids': [s['id'] for s in chosen], 'ndvi': [None]*size, 'ndmi': [None]*size,
           'valid_scene_count': [0]*size, 'max_clear_fraction': [0.0]*size}
    if rasters:
        mask = np.isfinite(np.array([r['ndvi'] for r in rasters], dtype=float))
        counts = mask.sum(axis=0)
        row['valid_scene_count'] = counts.tolist()
        row['max_clear_fraction'] = numbers(np.max([r['fraction'] for r in rasters], axis=0), 3)
        present = counts > 0
        for name in ('ndvi', 'ndmi'):
            medians = np.full(size, np.nan)
            medians[present] = np.nanmedian(np.array([r[name] for r in rasters], dtype=float)[:,present], axis=0)
            row[name] = numbers(medians, 4)
    return row, chosen, attempted


def seasonal_anomalies(records):
    """Leave the target year out of each calendar-month reference."""
    for row in records:
        others = [r for r in records if r['month'] != row['month'] and r['month'][5:] == row['month'][5:]]
        for name in ('ndvi', 'ndmi'):
            columns = np.array([r[name] for r in others], dtype=float).reshape(len(others), len(row[name]))
            count = np.isfinite(columns).sum(axis=0)
            reference = np.full(len(row[name]), np.nan)
            supported = count >= 3
            reference[supported] = np.nanmedian(columns[:,supported], axis=0)
            row[name + '_anomaly'] = numbers(np.array(row[name], dtype=float)-reference, 4)
            if name == 'ndvi':
                row['reference_year_count'] = count.tolist()


def acquire_satellite(config, cache, workers, lock=None):
    catalogue = None if lock is None else lock['sentinel_scenes']
    def run(month):
        pinned = None if catalogue is None else [s for s in catalogue if s['month'] == month]
        return monthly(config, month, cache, pinned)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        results = list(pool.map(run, months(config)))
    rows = [r for r, _, _ in results]
    seasonal_anomalies(rows)
    chosen = [s for _, scenes_used, _ in results for s in scenes_used]
    attempted = [s for _, _, scenes_tested in results for s in scenes_tested]
    return {'grid': display_grid(config['bounds'], config['vegetation_grid']), 'rows': rows,
            'source_pixels_m': S2_NATIVE_METRES}, chosen, attempted


def terrain_slopes(elevation, dx, dy):
    south, east = np.gradient(elevation, dy, dx)
    slope = np.degrees(np.arctan(np.hypot(south, east)))
    aspect = np.degrees(np.arctan2(-east, south)) % 360
    return slope, np.where(slope >= 1, aspect, np.nan)


def tile_code(lat, lon):
    return f'{"N" if lat >= 0 else "S"}{abs(lat):02d}_00_{"E" if lon >= 0 else "W"}{abs(lon):03d}_00'


def acquire_terrain(config):
    bounds, grid = config['bounds'], config['terrain_grid']
    west, south, east, north = bounds
    tiles = [f'Copernicus_DSM_COG_10_{tile_code(lat, lon)}_DEM'
             for lat in range(math.floor(south), math.ceil(north)) for lon in range(math.floor(west), math.ceil(east))]
    urls = [f'{DEM}{tile}/{tile}.tif' for tile in tiles]
    width, height = raster_shape(bounds, grid, 40)
    x_deg, y_deg = (east-west)/width, (north-south)/height
    with rasterio.Env(**HTTP), ExitStack() as stack:
        sources = [stack.enter_context(rasterio.open(url)) for url in urls]
        mosaic, _ = merge(sources, bounds=bounds, res=(x_deg, y_deg), nodata=np.nan, dtype='float32',
                          resampling=Resampling.bilinear)
    elevation = mosaic[0]
    width_m, height_m = size_m(bounds)
    slope, aspect = terrain_slopes(elevation, width_m/width, height_m/height)
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', RuntimeWarning)
        angle = np.radians(blocked(aspect, grid))
        sin, cos = np.nanmean(np.sin(angle), axis=1), np.nanmean(np.cos(angle), axis=1)
        aspect_mean = (np.degrees(np.arctan2(sin, cos)) + 360) % 360
        aspect_mean[np.hypot(sin, cos) < .15] = np.nan
        elevation_summary = numbers(np.nanmean(blocked(elevation, grid), axis=1), 1)
        slope_summary = numbers(np.nanmean(blocked(slope, grid), axis=1), 2)
    # WorldCover tiles use the latitude and longitude of the southwest corner.
    keys = [(lat, lon) for lat in range(3*math.floor(south/3), 3*math.ceil(north/3), 3)
            for lon in range(3*math.floor(west/3), 3*math.ceil(east/3), 3)]
    cover_urls = [f'{WORLDCOVER}ESA_WorldCover_10m_2021_v200_{"N" if lat>=0 else "S"}{abs(lat):02d}{"E" if lon>=0 else "W"}{abs(lon):03d}_Map.tif'
                  for lat, lon in keys]
    cover_width, cover_height = raster_shape(bounds, grid, 10)
    with rasterio.Env(**HTTP), ExitStack() as stack:
        sources = [stack.enter_context(rasterio.open(url)) for url in cover_urls]
        cover, _ = merge(sources, bounds=bounds, res=((east-west)/cover_width, (north-south)/cover_height), nodata=0)
    classes = blocked(cover[0], grid)
    counts = np.isin(classes, LAND_CLASSES).sum(axis=1)
    def fraction(yes_classes):
        return numbers(np.divide(np.isin(classes, yes_classes).sum(axis=1), counts,
                                 out=np.full(len(counts), np.nan), where=counts > 0), 4)
    return {
        'grid': display_grid(bounds, grid), 'elevation_m': elevation_summary, 'slope_deg': slope_summary,
        'aspect_deg': [None if v is None else v % 360 for v in numbers(aspect_mean, 1)], 'vegetation_cover_2021': fraction(VEGETATED),
        'shrubland_cover_2021': fraction((20,)), 'cropland_cover_2021': fraction((40,)),
        'worldcover_valid_fraction': numbers(counts/classes.shape[1], 4),
    }, {'dem_assets': urls, 'land_cover_assets': cover_urls}
