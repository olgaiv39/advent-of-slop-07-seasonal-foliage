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


def field(x, y, period, seed):
    """Continuous seeded material noise in a metre-scale plane."""
    px, py = x/period, y/period
    ix, iy = np.floor(px).astype(np.int64), np.floor(py).astype(np.int64)
    fx, fy = px-ix, py-iy
    sx, sy = fx*fx*(3-2*fx), fy*fy*(3-2*fy)

    def corner(dx, dy):
        value = (ix+dx)*374761393 + (iy+dy)*668265263 + seed*1274126177
        return (((value ^ (value >> 13))*1274126177) & 0xFFFF)/65535.0

    return ((1-sy)*((1-sx)*corner(0,0)+sx*corner(1,0)) +
            sy*((1-sx)*corner(0,1)+sx*corner(1,1)))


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
    broad = field(east, north, 370, 9)
    fractured = field(east, north, 61, 81)
    coarse = field(east, north, 10, 87)
    detail = field(east, north, 1.7, 37)
    grains = field(east, north, .17, 15)
    fold = np.sin(z*.083 + east*.0008 - north*.00054 + fractured*1.1)
    bed = np.sin(z*.028 + east*.0011 + north*.0008 + broad*1.8)
    scrub = np.array([53, 65, 45.]) + np.stack([broad*38, broad*31, broad*19], -1)
    # A thin, uneven sandstone palette suggests bedding, not mapped lithology.
    stone = np.array([128, 119, 106.]) + (fold*10 + bed*15 + fractured*24)[..., None]
    patch = .39*broad + .34*coarse + .27*detail
    outcrop = np.maximum(0, patch-.52)*2.1
    rock = np.clip((steep-.29)*1.12 + fold*.11 + bed*.12 + outcrop, 0, .98)[..., None]
    close_detail = (detail-.5)*23 + (grains-.5)*22
    fleck = (coarse-.5)*19 + (fractured-.5)*19 + close_detail*np.exp(-distance/90)
    colour = (scrub*(1-rock)+stone*rock) * (.44+.82*light[..., None])
    colour += fleck[..., None]
    haze = (1 - np.exp(-distance/9000.))[..., None]
    return np.clip(colour*(1-haze) + np.array([152, 165, 165])*haze, 0, 255)


def render(grid, bounds, out, high_resolution, guides=False):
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
    yy, xx = np.mgrid[0:HEIGHT, 0:WIDTH]
    pale = (1-(1-yy/HEIGHT)**2)[..., None]
    sky = np.array([105, 137, 154])*(1-pale) + np.array([220, 218, 198])*pale
    cloud = np.clip((field(xx*.63, yy*1.7, 260, 28)-.49)*57, 0, 27)
    cloud *= (.45+.55*field(xx, yy, 112, 22))*(1-yy/HEIGHT)
    plate = sky + cloud[..., None]
    if guides:
        # Zero is sky. Terrain stores log-distance in a compact byte map.
        distance_map = np.zeros((HEIGHT, WIDTH), dtype=np.uint8)
        levels = np.uint8(np.round(1 + 254*np.log1p(distances)/np.log1p(FAR)))
    # Near to far. Each column's current upper edge is its occlusion frontier.
    for col in range(WIDTH):
        edge, previous = HEIGHT, None
        for d in np.flatnonzero(np.isfinite(y[:, col])):
            next_edge = max(0, math.floor(y[d, col]))
            if next_edge >= edge:
                previous = None
                continue
            current = colour[d,col]
            if previous is None:
                plate[next_edge:edge,col] = current
            else:
                mix = np.linspace(0, 1, edge-next_edge, endpoint=False)[:,None]
                plate[next_edge:edge,col] = current*(1-mix) + previous*mix
            if guides:
                distance_map[next_edge:edge,col] = levels[d]
            edge, previous = next_edge, current
            if edge == 0:
                break
    if guides:
        Image.fromarray(distance_map).save(out/'view-depth.png', optimize=True)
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
    parser.add_argument('--guides', action='store_true', help='Export a camera-space depth guide for artwork')
    args = parser.parse_args()
    if args.glo30:
        grid, bounds = load_raster(args.glo30)
    else:
        raw = json.loads((ROOT/'public/data/terrain.json').read_text())
        grid = np.array(raw['elevation_m']).reshape(32,32)
        bounds = raw['grid']['bounds']
    render(grid, bounds, args.out, args.glo30 is not None, args.guides)


if __name__ == '__main__':
    main()
