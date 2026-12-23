"""Daily, UTC-aligned reanalysis, with explicit per-variable sample counts."""

import math
import hashlib
import json
from datetime import datetime, time, timedelta
from statistics import mean

from .acquire import WEATHER, cached_json, days, weather_url

COLUMNS = ('date', 'temperature_c', 'relative_humidity_pct', 'wind_m_s', 'precipitation_mm',
           'soil_water_0_7cm_m3_m3', 'vpd_kpa', 'days_since_rain', 'valid_hours')
LIMITS = {'temperature_2m': (-70, 60), 'relative_humidity_2m': (0, 100), 'wind_speed_10m': (0, 100),
          'precipitation': (0, 500), 'soil_moisture_0_to_7cm': (0, 1)}


def read_weather(source, model, start, end):
    keys = WEATHER[model]
    if source['utc_offset_seconds'] != 0 or any(source['hourly_units'].get(k) != u for k, u in keys.items()):
        raise ValueError(f'Unexpected units or timezone for {model}')
    hourly = source['hourly']
    axis = [datetime.fromisoformat(t) for t in hourly['time']]
    length = ((end - start).days + 1) * 24
    anchor = datetime.combine(start, time())
    if axis != [anchor + timedelta(hours=i) for i in range(length)]:
        raise ValueError(f'{model} hourly alignment or duplicate timestamp')
    result = {}
    for k in keys:
        low, high = LIMITS[k]
        if len(hourly[k]) != length:
            raise ValueError(f'Wrong length for {k}')
        if any(v is not None and (not math.isfinite(v) or not low <= v <= high) for v in hourly[k]):
            raise ValueError(f'Implausible {k}')
        result[k] = dict(zip(axis, hourly[k]))
    return result


def vpd(t, humidity):
    return 0.6108 * math.exp(17.27 * t / (237.3 + t)) * (1 - humidity / 100)


def aggregate(values, day, last_wet, threshold):
    base = datetime.combine(day, time())
    names = ('temperature_2m', 'relative_humidity_2m', 'wind_speed_10m', 'precipitation', 'soil_moisture_0_to_7cm')
    hours = [[values[k].get(base + timedelta(hours=n + int(k == 'precipitation'))) for n in range(24)] for k in names]
    vapour = [vpd(t, rh) if t is not None and rh is not None else None for t, rh in zip(hours[0], hours[1])]
    available = [[v for v in vector if v is not None] for vector in [*hours, vapour]]
    counts = [len(vector) for vector in available]
    result = [round((sum if i == 3 else mean)(vector), (2, 1, 2, 2, 4, 3)[i])
              if len(vector) >= (24 if i == 3 else 18) else None for i, vector in enumerate(available)]
    rain = result[3]
    if rain is None:
        last_wet = None
    elif rain >= threshold:
        last_wet = day
    return [day.isoformat(), *result, None if last_wet is None else (day-last_wet).days, counts], last_wet


def acquire_weather(config, cache):
    period = days(config)
    extra_end = period[-1] + timedelta(days=1)
    values, grids, inputs = {}, {}, []
    for model, variables in WEATHER.items():
        grids[model] = None
        values.update({k: {} for k in variables})
        for year in range(period[0].year, extra_end.year + 1):
            start = max(period[0], period[0].replace(year=year, month=1, day=1))
            end = min(extra_end, period[0].replace(year=year, month=12, day=31))
            url = weather_url(config, model, start, end)
            raw, _ = cached_json(url, cache, model)
            parsed = read_weather(raw, model, start, end)
            location = [round(raw['longitude'], 5), round(raw['latitude'], 5)]
            if grids[model] is not None and grids[model] != location:
                raise ValueError(f'{model} changed native cell across the series')
            grids[model] = location
            for name, hourly in parsed.items():
                values[name].update(hourly)
            payload = {k: raw[k] for k in ('latitude', 'longitude', 'utc_offset_seconds', 'hourly_units', 'hourly')}
            canonical = json.dumps(payload, sort_keys=True, separators=(',', ':')).encode()
            inputs.append({'source': model, 'request': url, 'canonical_values_sha256': hashlib.sha256(canonical).hexdigest()})
    records, wet = [], None
    for day in period:
        record, wet = aggregate(values, day, wet, config['rain_threshold_mm'])
        records.append(record)
    return {'columns': COLUMNS, 'rows': records, 'grid_centres_lon_lat': grids, 'time_zone': 'UTC',
            'rain_threshold_mm': config['rain_threshold_mm'],
            'valid_hours_order': list(COLUMNS[1:7])}, inputs
