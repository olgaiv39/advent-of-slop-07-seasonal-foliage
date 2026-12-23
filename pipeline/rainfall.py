"""Optional CHIRPS polygon series using the public SERVIR subset service."""

import json
import math
import time
from datetime import datetime
from urllib.parse import urlencode
from urllib.request import urlopen

from .acquire import days

API = 'https://climateserv.servirglobal.net/chirps'


def request(url):
    with urlopen(url, timeout=35) as response:
        value = json.load(response)
    return json.loads(value) if isinstance(value, str) and value.startswith(('[', '{')) else value


def array_entry(value):
    return value[0] if isinstance(value, list) and len(value) == 1 else value


def chirps(config, cache):
    start, end = [datetime.fromisoformat(config[k]) for k in ('start', 'end')]
    west, south, east, north = config['bounds']
    shape = {'type': 'Polygon', 'coordinates': [[[west,south],[east,south],[east,north],[west,north],[west,south]]]}
    arguments = {'datatype': 0, 'begintime': start.strftime('%m/%d/%Y'), 'endtime': end.strftime('%m/%d/%Y'),
                 'intervaltype': 0, 'operationtype': 5, 'dateType_Category': 'default', 'geometry': json.dumps(shape, separators=(',', ':'))}
    path = cache / f"chirps-{config['start']}-{config['end']}.json"
    url = f'{API}/submitDataRequest/?{urlencode(arguments)}'
    if path.exists():
        raw = json.loads(path.read_text())
    else:
        job = array_entry(request(url))
        if not isinstance(job, str) or len(job) != 36:
            raise ValueError(f'ClimateSERV rejected the subset request: {job!r}')
        for _ in range(45):
            status = float(array_entry(request(f'{API}/getDataRequestProgress/?id={job}')))
            if status < 0:
                raise ValueError('ClimateSERV could not process the requested polygon')
            if status >= 100:
                break
            time.sleep(4)
        else:
            raise TimeoutError('ClimateSERV subset was unavailable within three minutes')
        raw = request(f'{API}/getDataFromRequest/?id={job}')
        path.write_text(json.dumps(raw, separators=(',', ':')))
    values = {}
    for row in raw['data']:
        # ClimateSERV uses month/day/year in its response, including leading-zero-free values.
        d = datetime.strptime(row['date'], '%m/%d/%Y').date().isoformat()
        val = float(row['value']['avg'])
        if d in values:
            raise ValueError(f'Duplicate CHIRPS day {d}')
        values[d] = round(val, 3) if math.isfinite(val) and 0 <= val <= 500 else None
    rows = [[d.isoformat(), values.get(d.isoformat())] for d in days(config)]
    if sum(r[1] is not None for r in rows) < .95*len(rows):
        raise ValueError('CHIRPS subset returned less than 95% usable dates')
    return {'columns': ['date', 'precipitation_mm'], 'rows': rows,
            'source': 'CHIRPS daily, area average via SERVIR ClimateSERV', 'native_degrees': .05,
            'bounds': config['bounds'], 'request': url}
