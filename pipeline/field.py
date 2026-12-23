"""Audit the published gravimetric measurements separately from model inputs."""

import math
from collections import Counter
from datetime import date, datetime

import openpyxl

from .acquire import LFMC, digest, download

PROTOCOL_FIELDS = ('Time range for sampling', 'Fresh samples weighing location', 'Drying time (h)',
                   'Drying temperature (°C)', 'OBSERVATIONS')


def distance_km(origin, point):
    a, b = [math.radians(p[1]) for p in (origin, point)]
    dl = math.radians(point[0]-origin[0])
    d = math.sin((b-a)/2)**2 + math.cos(a)*math.cos(b)*math.sin(dl/2)**2
    return 6371.0088 * 2 * math.asin(min(1, math.sqrt(d)))


def sampling_date(raw):
    if isinstance(raw, datetime):
        return raw.date().isoformat()
    if isinstance(raw, date):
        return raw.isoformat()
    return datetime.strptime(str(raw).removesuffix('.0'), '%Y%m%d').date().isoformat()


def present(value):
    return value is not None and str(value).strip().lower() not in ('', 'na', 'n/a', 'nan', 'unknown')


def inventory(rows):
    return {'records': len(rows), 'sites': len({r['site'] for r in rows}),
            'dates': [min(r['date'] for r in rows), max(r['date'] for r in rows)] if rows else None,
            'taxa': dict(sorted(Counter(r['taxon'] for r in rows if r['taxon']).items())),
            'functional_types': dict(sorted(Counter(r['functional_type'] for r in rows if r['functional_type']).items())),
            'land_cover': dict(sorted(Counter(r['land_cover'] for r in rows if r['land_cover']).items())),
            'missing': {k: sum(not present(row[k]) for row in rows) for k in ('taxon', 'functional_type', 'protocol', 'land_cover', 'sample_kind', 'sample_time')},
            'flagged_rows': sum(present(r['flag']) for r in rows),
            'isolated_rows': sum(r['isolated'] is True for r in rows),
            'missing_isolation_flag': sum(r['isolated'] is None for r in rows)}


def acquire_field(config, cache):
    path = download(LFMC, cache / 'Globe-LFMC-2.0.xlsx')
    sha = digest(path)
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    centre = [(config['bounds'][i]+config['bounds'][i+2])/2 for i in range(2)]
    west, south, east, north = config['bounds']
    rejected = Counter()
    records, ids = [], set()
    counts = Counter()
    try:
        values = wb['LFMC data'].iter_rows(max_col=24, values_only=True)
        header = next(values)
        for values_row in values:
            row = dict(zip(header, values_row))
            country = str(row['Country']).lower()
            if country not in ('south africa', 'republic of south africa'):
                continue
            counts['country_input_rows'] += 1
            try:
                id_ = int(row['Sorting ID'])
                lat = float(row['Latitude (WGS84, EPSG:4326)'])
                lon = float(row['Longitude (WGS84, EPSG:4326)'])
                observed = sampling_date(row['Sampling date (YYYYMMDD)'])
                value = float(row['LFMC value (%)'])
                if not 16 <= lon <= 33 or not -35 <= lat <= -22:
                    raise ValueError('coordinate')
                if not math.isfinite(value) or not 0 <= value <= 1000:
                    raise ValueError('value')
                if not present(row['Site name']):
                    raise ValueError('site')
            except (TypeError, ValueError, OverflowError) as exc:
                rejected[str(exc) if str(exc) in ('coordinate', 'value', 'site') else 'missing_or_invalid_required_field'] += 1
                continue
            if id_ in ids:
                rejected['duplicate_id'] += 1
                continue
            ids.add(id_)
            distance = distance_km(centre, (lon, lat))
            scope = 'window' if west <= lon <= east and south <= lat <= north else 'region' if distance <= config['field_radius_km'] else 'outside'
            def value_or_none(k):
                return str(row[k]).strip() if present(row[k]) else None
            isolation = str(row['Isolated data point']).strip().lower()
            records.append({
                'id': id_, 'site': str(row['Site name']), 'position': [round(lon, 6), round(lat, 6)],
                'scope': scope, 'distance_km': round(distance, 3), 'date': observed,
                'sample_time': value_or_none('Sampling time (24h format)'), 'lfmc_pct_dry_mass': round(value, 3),
                'taxon': value_or_none('Species collected'), 'functional_type': value_or_none('Species functional type'),
                'land_cover': value_or_none('IGBP Land Cover'), 'protocol': value_or_none('Protocol'),
                'sample_kind': value_or_none('Individual sample or mean value'), 'flag': value_or_none('Extra information/Quality Flag'),
                'isolated': {'true': True, 'false': False, '1': True, '0': False}.get(isolation),
            })
        protocols = wb['Protocol'].values
        keys = next(protocols)
        scoped = [r for r in records if r['scope'] != 'outside']
        codes = {r['protocol'] for r in scoped if r['protocol']}
        methods = {str(r[0]): {k: v for k, v in zip(keys, r) if k in PROTOCOL_FIELDS and isinstance(v, (int, float, str))}
                   for r in protocols if str(r[0]) in codes}
    finally:
        wb.close()
    audit = {'evidence_type': 'direct_observation', 'quantity': 'live_fuel_moisture_content',
            'units': '% dry mass', 'method': 'gravimetric fresh and oven-dry mass', 'scope_radius_km': config['field_radius_km'],
            'radius_origin_lon_lat': centre, 'workbook_sha256': sha, 'country_rows_screened': counts['country_input_rows'],
            'country_rows_rejected': dict(rejected), 'south_africa': inventory(records),
            'study_window': inventory([r for r in scoped if r['scope'] == 'window']), 'study_region_including_window': inventory(scoped),
            'in_export_period': inventory([r for r in scoped if config['start'] <= r['date'] <= config['end']]),
            'regional_protocols': methods, 'observations': sorted(scoped, key=lambda a: (a['date'], a['id'])),
            'dead_fuel_moisture': {'evidence_type': 'direct_observation', 'records': 0, 'sites': 0, 'status': 'no suitable public series verified'}}
    return audit, {'download': LFMC, 'sha256': sha}
