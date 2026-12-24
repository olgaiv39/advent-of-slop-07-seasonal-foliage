"""Measure the visible sky/terrain edge in captured browser pixels.

For the lens, independently locate the warm line in the reveal screenshot and
the material boundary in the artwork screenshot. For Observe, predict where
the unchanged profile should land after the viewport's cover crop, then find
the visible edge in the actual rendered canvas.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

VIEWPORTS = [1440,1280,1024,768,390,375]
RATIO = 1.6


def pixels(path):
    with Image.open(path) as image:
        return np.asarray(image.convert('RGB'),dtype=float)


def expected_trace(profile, size, lens):
    width,height = size
    scale = min(width/RATIO,height) if lens else max(width/RATIO,height)
    keep_width = scale*RATIO
    anchor = .5 if lens or width >= height else .52
    x0 = (width-keep_width)*anchor
    y0 = (height-scale)*(.5 if lens else .52)
    source_x = (np.arange(width)+.5-x0)/keep_width
    normalized = (np.arange(len(profile['horizon']))+.5)/len(profile['horizon'])
    source_y = np.interp(source_x,normalized,np.asarray(profile['horizon'])[:,0])
    return y0+scale*source_y,(source_x>.04)&(source_x<.96)


def locate_edge(rgb, predicted, columns):
    gray = rgb @ np.array([.22,.69,.09])
    found = []
    for x in columns:
        y = int(round(predicted[x]))
        rows = np.arange(y-6,y+7)
        band = slice(max(0,x-3),min(gray.shape[1],x+4))
        delta = (gray[rows-2,band]-gray[rows+1,band]).mean(axis=1)
        idx = np.argmax(delta - .6*np.abs(rows-y))
        if delta[idx] >= 7:
            found.append((x,rows[idx]))
    return np.array(found).reshape((-1,2))


def compare(profile, directory, viewport, lens):
    kind = 'art' if lens else 'opening'
    rgb = pixels(directory/f'alignment-{kind}-{viewport}.png')
    height,width = rgb.shape[:2]
    predicted,valid = expected_trace(profile,(width,height),lens)
    columns = np.flatnonzero(valid & (predicted>=12) & (predicted<height-12))[::3]
    target = predicted.copy()
    if lens:
        overlay = pixels(directory/f'alignment-overlay-{viewport}.png')
        red,green,blue = overlay.transpose(2,0,1)
        # The anti-aliased stroke projects to about one CSS pixel on phones.
        # Its yellow chroma distinguishes it from both the cool sky and dark fill.
        gold = (red>151)&(green>143)&(green-blue>12)&(red-blue>16)
        positions = {}
        for x in columns:
            y = int(round(predicted[x]))
            hits = np.flatnonzero(gold[y-4:y+5,x])
            if len(hits):
                positions[x] = y-4+np.mean(hits)
        assert len(positions) >= .9*len(columns), f'Only {len(positions)} visible overlay columns at {viewport}'
        columns = np.array(list(positions))
        for x,y in positions.items():
            target[x] = y
    found = locate_edge(rgb,predicted,columns)
    coverage = len(found)/len(columns)
    assert coverage >= .88, f'Only {coverage:.1%} of skyline columns identifiable at {viewport} ({kind})'
    errors = np.abs(found[:,1]-target[found[:,0]])
    report = {
        'view': 'Geographic Lens' if lens else 'Observe',
        'viewportWidth': viewport, 'rasterWidth': width,'rasterHeight': height,
        'sampledColumns': len(columns), 'classifiedColumns': len(found),
        'meanPx': round(float(errors.mean()),3), 'p95Px': round(float(np.percentile(errors,95)),3),
        'maxPx': round(float(errors.max()),3),
    }
    assert report['p95Px'] <= 3.5, f'Visible skyline misregistration: {report}'
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('capture_dir',type=Path)
    parser.add_argument('--profile',type=Path,default=Path('public/geography/profile.json'))
    args = parser.parse_args()
    profile = json.loads(args.profile.read_text())
    reports = [compare(profile,args.capture_dir,width,lens) for width in VIEWPORTS for lens in [False,True]]
    output = json.dumps(reports,indent=2)
    (args.capture_dir/'alignment.json').write_text(output+'\n')
    print(output)
