"""Offline valley plate and profile. Dependencies: NumPy, Pillow, GDAL CLI (optional)."""
import argparse
import json
import math
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
# WGS84 longitude / latitude. Azimuth clockwise from true north.
LON, LAT, BEARING, FOV, PITCH = 18.948, -33.982, 119, 68, 0
EYE_ABOVE_SURFACE = 3
WIDTH, HEIGHT = 1536, 960
FAR = 18_000


def local_scales(latitude):
    """Metres per degree in an ellipsoidal equirectangular local projection."""
    a, e2 = 6378137, 0.00669437999014
    phi = math.radians(latitude)
    scale = math.sqrt(1 - e2 * math.sin(phi)**2)
    return (math.pi / 180 * a * math.cos(phi) / scale,
            math.pi / 180 * a * (1 - e2) / scale**3)


def geographic(east, north):
    dx, dy = local_scales(LAT)
    return LON + east / dx, LAT + north / dy


def sample(grid, bounds, lon, lat):
    """Bilinear interpolation on pixel centres, rejecting points beyond the grid."""
    west, south, east, north = bounds
    rows, cols = grid.shape
    x = (lon - west) * cols / (east - west) - .5
    y = (north - lat) * rows / (north - south) - .5
    valid = (x >= 0) & (x <= cols - 1) & (y >= 0) & (y <= rows - 1)
    x, y = np.clip(x, 0, cols - 1), np.clip(y, 0, rows - 1)
    col, row = np.minimum(x.astype(int), cols - 2), np.minimum(y.astype(int), rows - 2)
    u, v = x - col, y - row
    z = ((1-v)*((1-u)*grid[row,col]+u*grid[row,col+1]) +
         v*((1-u)*grid[row+1,col]+u*grid[row+1,col+1]))
    return np.where(valid, z, np.nan)


def rays(width, distances):
    """Return local east, north and perspective depth, broadcasting D × W."""
    tan_half_fov = math.tan(math.radians(FOV / 2))
    bearing = math.radians(BEARING)
    across = ((np.arange(width) + .5) / width * 2 - 1) * tan_half_fov
    angle = bearing + np.arctan(across)
    return (distances[:, None] * np.sin(angle), distances[:, None] * np.cos(angle),
            distances[:, None] / np.sqrt(1 + across**2))


def projected_y(z, depth, camera_z, width=WIDTH, height=HEIGHT):
    # Zero camera roll. Pitch rotates the vertical and forward camera coordinates.
    p = math.radians(PITCH)
    up = z - camera_z
    image_up = up * math.cos(p) - depth * math.sin(p)
    image_depth = depth * math.cos(p) + up * math.sin(p)
    focal_px = width / (2 * math.tan(math.radians(FOV / 2)))
    safe_depth = np.where(image_depth > 0, image_depth, np.nan)
    return height / 2 - focal_px * image_up / safe_depth


def skyline(y):
    """The uppermost visible sample in every column and its depth index."""
    safe = np.where(np.isfinite(y), y, np.inf)
    return np.min(safe, axis=0), np.argmin(safe, axis=0)


def load_raster(path):
    info = json.loads(subprocess.check_output(['gdalinfo', '-json', str(path)]))
    wkt = info['coordinateSystem']['wkt']
    if not wkt.startswith('GEOGCRS[') or 'ID["EPSG",4326]' not in wkt:
        raise ValueError('Expected a WGS84 longitude/latitude input raster')
    west, dx, sx, north, sy, dy = info['geoTransform']
    cols, rows = info['size']
    if sx or sy or dx <= 0 or dy >= 0 or max(cols, rows) > 1600:
        raise ValueError('Expected a north-up, cropped raster (maximum 1600 samples per axis)')
    xyz = subprocess.check_output(['gdal_translate', '-q', '-of', 'XYZ', str(path), '/vsistdout/'])
    z = np.loadtxt(xyz.splitlines(), usecols=2).reshape(rows, cols)
    if not np.all(np.isfinite(z) & (z > -100) & (z < 3000)):
        raise ValueError('Raster has missing or out-of-range elevations')
    return z, (west, north + dy * rows, west + dx * cols, north)


def material(grid, bounds, east, north, z, distance):
    """Illustrative material using slope, aspect, strata and distance haze."""
    dx, dy = local_scales(LAT)
    spacing = max(30, (bounds[2]-bounds[0])*dx/grid.shape[1]*.45)
    def elevation(de, dn):
        lon, lat = geographic(east+de, north+dn)
        return sample(grid, bounds, lon, lat)
    step_e = np.nan_to_num((elevation(spacing, 0)-elevation(-spacing, 0))/(2*spacing))
    step_n = np.nan_to_num((elevation(0, spacing)-elevation(0, -spacing))/(2*spacing))
    steep = np.hypot(step_e, step_n)
    light = np.clip((.72 + .46*step_e - .37*step_n)/np.sqrt(1+steep**2), .18, 1)
    z = np.nan_to_num(z)
    fold = np.sin(z*.067 + east*.0008 - north*.00054)
    band = .5 + .5*np.sin(z*.023 + east*.0011 + north*.0008)
    scrub = np.array([59, 73, 52.]) + np.stack([band*14, band*12, band*9], -1)
    stone = np.array([115, 104, 93.]) + (fold*9 + band*13)[..., None]
    rock = np.clip((steep-.19)*1.12 + fold*.11 + (z-950)*.00008, 0, .92)[..., None]
    colour = (scrub*(1-rock)+stone*rock) * (.43+.86*light[..., None])
    fleck = (np.sin(east*.23 + north*.19) * np.sin(east*.11 - north*.23))
    colour += (fleck*(5+rock[..., 0]*6))[..., None]
    haze = (1 - np.exp(-distance/9000.))[..., None]
    return np.clip(colour*(1-haze) + np.array([152, 165, 165])*haze, 0, 255)


def render(grid, bounds, out, high_resolution):
    out.mkdir(parents=True, exist_ok=True)
    camera_z = float(sample(grid, bounds, LON, LAT)) + EYE_ABOVE_SURFACE
    # Sub-cell ray steps keep edges continuous. They do not add source detail.
    distances = np.unique(np.concatenate([np.geomspace(.9, 180, 130), np.arange(180, FAR+1, 21)]))
    east, north, depth = rays(WIDTH, distances)
    lon, lat = geographic(east, north)
    z = sample(grid, bounds, lon, lat)
    y = projected_y(z, depth, camera_z)
    crest, crest_index = skyline(y)
    if not np.isfinite(crest).all():
        raise ValueError('View extends beyond the source')
    colour = material(grid, bounds, east, north, z, distances[:, None])
    rows = np.linspace(0, 1, HEIGHT)[:, None, None]
    sky = np.array([112, 145, 159])*(1-rows)**2 + np.array([222, 222, 201])*(1-(1-rows)**2)
    plate = np.broadcast_to(sky, (HEIGHT, WIDTH, 3)).copy()
    # Back to front. The nearest terrain sample above a pixel claims that pixel.
    for col in range(WIDTH):
        edge = HEIGHT
        for d in np.flatnonzero(np.isfinite(y[:, col])):
            next_edge = max(0, math.floor(y[d, col]))
            if next_edge >= edge:
                continue
            plate[next_edge:edge,col] = colour[d,col]
            edge = next_edge
            if edge == 0:
                break
    rng = np.random.default_rng(108)
    grain = rng.normal(0, 1.8, (HEIGHT, WIDTH, 1))
    Image.fromarray(np.uint8(np.clip(plate+grain,0,255))).save(out/'valley.webp', quality=87, method=6)
    # North-up overview. Its pixel extent is the scene's geographic domain.
    overview_y, overview_x = np.mgrid[0:144, 0:160]
    west, south, east_bound, north_bound = bounds
    map_lon = west + (overview_x + .5) / 160 * (east_bound - west)
    map_lat = north_bound - (overview_y + .5) / 144 * (north_bound - south)
    half_x = (east_bound - west) / (2 * grid.shape[1])
    half_y = (north_bound - south) / (2 * grid.shape[0])
    map_z = sample(grid, bounds, np.clip(map_lon, west + half_x*1.001, east_bound - half_x*1.001),
                   np.clip(map_lat, south + half_y*1.001, north_bound - half_y*1.001))
    slope_n, slope_e = np.gradient(map_z)
    tone = np.clip(.55 + map_z/4100 + (slope_n-slope_e)/145, .36, 1)
    Image.fromarray(np.uint8(tone[..., None] * np.array([207, 213, 182]))).save(
        out/'overview.webp', quality=82)
    count = 192
    # Camera-axis cross-section, sampled independently of the visible horizon.
    along = np.linspace(0, FAR, 121)
    ax, ay, _ = rays(1, along)
    section = sample(grid, bounds, *geographic(ax[:, 0], ay[:, 0]))
    available = int(np.count_nonzero(np.isfinite(section)))
    profile = {
        'camera': {'longitude': LON, 'latitude': LAT, 'elevationM': round(camera_z, 1),
                   'bearing': BEARING, 'fov': FOV, 'pitch': PITCH, 'eyeOffsetM': EYE_ABOVE_SURFACE},
        'bounds': list(bounds), 'dimensions': [WIDTH, HEIGHT], 'maxDistanceM': FAR,
        'elevationRangeM': [int(math.floor(grid.min())), int(math.ceil(grid.max()))],
        'support': 'glo30' if high_resolution else 'aggregate',
        'horizon': [[round(float(crest[i]/HEIGHT), 6), round(float(distances[crest_index[i]])),
                     round(float(z[crest_index[i],i]))] for i in np.arange(count)*(WIDTH//count)+WIDTH//count//2],
        'section': [round(float(v)) for v in section[:available]],
        'sectionStepM': int(along[1]),
    }
    (out/'profile.json').write_text(json.dumps(profile, separators=(',', ':'))+'\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--glo30', type=Path, help='Cropped, north-up WGS84 GeoTIFF')
    parser.add_argument('--out', type=Path, default=ROOT/'public/geography')
    args = parser.parse_args()
    if args.glo30:
        grid, bounds = load_raster(args.glo30)
    else:
        raw = json.loads((ROOT/'public/data/terrain.json').read_text())
        grid = np.array(raw['elevation_m']).reshape(32,32)
        bounds = raw['grid']['bounds']
    render(grid, bounds, args.out, args.glo30 is not None)


if __name__ == '__main__':
    main()
