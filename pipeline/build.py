"""Build small JSON assets and a content-addressed provenance manifest."""

import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .acquire import digest
from .field import acquire_field
from .rainfall import chirps
from .spatial import acquire_satellite, acquire_terrain, size_m
from .weather import acquire_weather

SOURCE_INFO = {
    'sentinel2': {'description': 'Sentinel-2 Level-2A bottom-of-atmosphere surface reflectance',
                  'reference': 'https://github.com/Element84/earth-search/blob/main/docs/collections/sentinel-2-l2a.md',
                  'alternative_access': 'https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a',
                  'licence': 'https://cds.climate.copernicus.eu/licences/ec-sentinel',
                  'credit': 'Contains modified Copernicus Sentinel data (2021–2025) via Earth Search.',
                  'native_resolution_m': {'B04': 10, 'B8A': 20, 'B11': 20, 'SCL': 20}},
    'era5_land': {'reference': 'https://doi.org/10.24381/cds.e2161bac', 'access': 'https://open-meteo.com/en/docs/historical-weather-api',
                  'licence': 'https://open-meteo.com/en/license', 'native_degrees': 0.1, 'native_step_hours': 1},
    'era5': {'reference': 'https://doi.org/10.24381/cds.adbb2d47', 'access': 'https://open-meteo.com/en/docs/historical-weather-api',
             'licence': 'https://open-meteo.com/en/license', 'native_degrees': 0.25, 'native_step_hours': 1},
    'dem': {'reference': 'https://registry.opendata.aws/copernicus-dem/',
            'licence': 'https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf',
            'native_resolution_m': 30, 'source_imagery_years': [2011,2015],
            'credit': 'Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.',
            'liability': 'The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.'},
    'worldcover': {'reference': 'https://esa-worldcover.org/en/data-access', 'licence': 'https://creativecommons.org/licenses/by/4.0/',
                   'credit': 'Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.',
                   'year': 2021, 'native_resolution_m': 10},
    'lfmc': {'reference': 'https://doi.org/10.1038/s41597-024-03159-6', 'dataset': 'https://doi.org/10.6084/m9.figshare.25413790',
             'licence': 'https://creativecommons.org/publicdomain/zero/1.0/'},
    'chirps': {'reference': 'https://doi.org/10.1038/sdata.2015.66', 'access': 'https://chc.ucsb.edu/data/chirps/',
               'licence': 'https://chc.ucsb.edu/data/chirps/', 'native_degrees': .05, 'native_step_hours': 24},
}
SCHEMA = {
    'daily.json': {
        'temperature_c': ['reanalysis', 'era5_land', '°C'],
        'relative_humidity_pct': ['reanalysis', 'era5_land', '%'],
        'wind_m_s': ['reanalysis', 'era5', 'm/s'],
        'precipitation_mm': ['reanalysis', 'era5', 'mm/day'],
        'soil_water_0_7cm_m3_m3': ['reanalysis', 'era5_land', 'm³/m³'],
        'vpd_kpa': ['derived_environmental', 'era5_land', 'kPa'],
        'days_since_rain': ['derived_environmental', 'era5', 'days'],
    },
    'vegetation.json': {
        'ndvi': ['satellite_derived', 'sentinel2', '1'], 'ndmi': ['satellite_derived', 'sentinel2', '1'],
        'ndvi_anomaly': ['derived_environmental', 'sentinel2', 'index difference'],
        'ndmi_anomaly': ['derived_environmental', 'sentinel2', 'index difference'],
    },
    'terrain.json': {
        'elevation_m': ['derived_environmental', 'dem', 'm'], 'slope_deg': ['derived_environmental', 'dem', '°'],
        'aspect_deg': ['derived_environmental', 'dem', '° clockwise from north'],
        'vegetation_cover_2021': ['satellite_derived', 'worldcover', 'fraction'],
        'shrubland_cover_2021': ['satellite_derived', 'worldcover', 'fraction'],
        'cropland_cover_2021': ['satellite_derived', 'worldcover', 'fraction'],
    },
    'field.json': {'lfmc_pct_dry_mass': ['direct_observation', 'lfmc', '% dry mass']},
    'chirps.json': {'precipitation_mm': ['satellite_station_blend', 'chirps', 'mm/day']},
}


def canonical(data):
    return (json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)+'\n').encode()


def cached_analysis(path, acquire):
    if path.exists():
        return json.loads(path.read_text())
    outcome = acquire()
    path.write_bytes(canonical(outcome))
    return outcome


def build(config, cache, out, workers=4, lock=None, with_chirps=False):
    scope = hashlib.sha256(canonical(config)).hexdigest()[:14]
    working = cache / scope
    working.mkdir(exist_ok=True, parents=True)
    path = working / 'satellite'
    path.mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=5) as pool:
        weather = pool.submit(acquire_weather, config, working)
        satellite = pool.submit(acquire_satellite, config, path, workers, lock)
        terrain = pool.submit(cached_analysis, working/'terrain-summary.json', lambda: acquire_terrain(config))
        field = pool.submit(cached_analysis, working/'field-summary.json', lambda: acquire_field(config, cache))
        rainfall = pool.submit(chirps, config, working) if with_chirps else None
        daily, weather_requests = weather.result()
        elevation, terrain_inputs = terrain.result()
        field_audit, field_input = field.result()
        vegetation, chosen, attempted = satellite.result()
        rain = rainfall.result() if rainfall else None
    exports = {'daily.json': daily, 'vegetation.json': vegetation, 'terrain.json': elevation, 'field.json': field_audit}
    if rain is not None:
        exports['chirps.json'] = rain
    out.mkdir(exist_ok=True, parents=True)
    for filename, payload in exports.items():
        (out/filename).write_bytes(canonical(payload))
    provenance = {
        'schema_version': 1, 'study': config, 'dimensions_approx_m': [round(v) for v in size_m(config['bounds'])],
        'source_info': {k: v for k,v in SOURCE_INFO.items() if k != 'chirps' or rain is not None},
        'schema': {filename: SCHEMA[filename] for filename in exports},
        'evidence_types': {
            'direct_observation': 'Field sample measurement',
            'satellite_derived': 'Index or map-based estimate derived from sensor data',
            'reanalysis': 'Gridded reconstruction from a numerical model and assimilated observations',
            'derived_environmental': 'Computed from documented source variables',
            'satellite_station_blend': 'Satellite and rain gauge gridded product',
            'synthetic_parameter': 'Reserved for future simulation parameters; none exported here',
        },
        'sentinel_scenes': chosen, 'sentinel_attempts': attempted if lock is None else lock['sentinel_attempts'],
        'reanalysis_requests': weather_requests, 'field_input': field_input, **terrain_inputs,
        'exports': {f: {'bytes': (out/f).stat().st_size, 'sha256': digest(out/f)} for f in exports},
    }
    (out/'provenance.json').write_bytes(canonical(provenance))
    return provenance
