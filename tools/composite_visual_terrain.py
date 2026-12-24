"""Register an illustrative material study to the geometry exported by visual_terrain.

The photographic detail is illustrative. The surface/sky boundary and distance
shading are restricted to the camera-space GLO-30 depth guide.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
DESKTOP = (1584, 990)
MOBILE = (960, 600)


def smooth(values, radius):
    return np.convolve(np.pad(values, radius, mode='edge'),
                       np.ones(2*radius+1)/(2*radius+1), mode='valid')


def find_study_edge(rgb, guide_edge):
    """Trace the study's visible sky-to-ground break near the guide silhouette."""
    height, width, _ = rgb.shape
    luminance = rgb @ np.array([.22,.69,.09])
    edge = (luminance[:-8] - luminance[8:])
    # Shift edge differences to the centred pixel, then average adjacent columns.
    edge = np.pad(edge, ((4,4),(0,0)), mode='edge')
    score = sum(edge[:,np.clip(np.arange(width)+i,0,width-1)] for i in range(-4,5))/9
    # Limit the fit to plausible local displacements. The actual compositing
    # boundary is selected by the DEM mask later, never by these scores.
    offsets = np.arange(-52,53)
    candidate = np.clip(guide_edge.astype(int)[None,:]+offsets[:,None], 0, height-1)
    quality = np.take_along_axis(score,candidate,axis=0)-np.abs(offsets[:,None])*.11
    # A small continuity cost avoids mistaking isolated cloud or rock edges for
    # the horizon. Solve across columns in the same range of candidate offsets.
    steps = np.arange(-4,5)
    parents = np.empty(quality.shape,dtype=np.int16)
    previous = quality[:,0]
    indices = np.arange(len(offsets))
    neighbors = np.clip(indices[:,None]+steps,0,len(offsets)-1)
    for col in range(1,width):
        transition = previous[neighbors] - np.abs(steps)*1.3
        best = transition.argmax(axis=1)
        parents[:,col] = neighbors[indices,best]
        previous = quality[:,col]+transition[indices,best]
    selected = np.empty(width,dtype=int)
    selected[-1] = previous.argmax()
    for col in range(width-1,0,-1):
        selected[col-1] = parents[selected[col],col]
    return smooth(candidate[selected,np.arange(width)].astype(float),3)


def vertical_sample(rgb, source_rows):
    width = rgb.shape[1]
    clipped = np.clip(source_rows,0,rgb.shape[0]-1)
    base = clipped.astype(int)
    fraction = (clipped-base)[...,None]
    return ((1-fraction)*rgb[base,np.arange(width)] +
            fraction*rgb[np.minimum(base+1,rgb.shape[0]-1),np.arange(width)])


def composite(study, guide, out):
    with Image.open(study) as opened:
        rgb = np.asarray(opened.convert('RGB').resize(DESKTOP,Image.Resampling.LANCZOS),dtype=float)
    with Image.open(guide) as opened:
        depth_img = opened.convert('L').resize(DESKTOP,Image.Resampling.NEAREST)
    depth = np.asarray(depth_img)
    height,width = depth.shape
    if not np.all(np.any(depth > 0,axis=0)) or np.any(depth[0] > 0):
        raise ValueError('The depth guide must have a sky break in each image column')
    edge = np.argmax(depth > 0,axis=0)
    study_edge = find_study_edge(rgb,edge)
    rows = np.arange(height)[:,None]
    away = rows - edge[None,:]
    delta = (study_edge-edge)[None,:]
    # Two independent samples are pulled slightly apart near the boundary
    # so the study's original edge cannot appear on the wrong side of the mask.
    above = rows + (delta-1.6)*np.clip(rows/edge[None,:],0,1)
    below = rows + (delta+1.6)*np.exp(-np.maximum(0,away)/102)
    sky = vertical_sample(rgb,above)
    terrain = vertical_sample(rgb,below)
    # Depth-derived separation plus restrained fill on the far terrain.
    # This leaves the study's directional light and material contrast legible.
    metres = np.expm1((np.maximum(depth.astype(float),1)-1)/254*np.log1p(18000))
    air = (.085*(1-np.exp(-metres/4200)))[...,None]
    terrain = terrain*(1-air) + np.array([137,161,182])*air
    local = np.asarray(depth_img.filter(ImageFilter.GaussianBlur(radius=3)),dtype=float)
    backlit_edge = np.clip((local-depth.astype(float))/58,0,.12)[...,None]
    terrain *= 1-backlit_edge*np.clip(away[...,None]/8,0,1)
    pic = np.where(depth[...,None]>0,terrain,sky)
    image = Image.fromarray(np.uint8(np.clip(pic,0,255)))
    out.mkdir(parents=True,exist_ok=True)
    image.save(out/'jonkershoek-refined.webp',quality=94,method=6)
    image.resize(MOBILE,Image.Resampling.LANCZOS).save(
        out/'jonkershoek-refined-mobile.webp',quality=89,method=6)
    displacement = np.abs(study_edge-edge)
    print(json.dumps({'master': DESKTOP,'mobile': MOBILE,
                      'materialRegistrationP95Px': float(np.percentile(displacement,95)),
                      'materialRegistrationMaxPx': float(displacement.max())}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('study',type=Path)
    parser.add_argument('guide',type=Path)
    parser.add_argument('--out',type=Path,default=ROOT/'public/art')
    args = parser.parse_args()
    composite(args.study,args.guide,args.out)
