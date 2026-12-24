import { landscapeSource } from './landscape-art.js';

type Bounds = readonly [west: number, south: number, east: number, north: number];
type HorizonSample = readonly [imageY: number, distanceM: number, elevationM: number];
type Viewpoint = {
  longitude: number; latitude: number; elevationM: number; eyeOffsetM: number;
  bearing: number; fov: number; pitch: number;
};
type Profile = {
  camera: Viewpoint;
  bounds: Bounds;
  dimensions: [width: number, height: number];
  horizon: HorizonSample[];
  section: number[];
  sectionStepM: number;
  elevationRangeM: [minimum: number, maximum: number];
  maxDistanceM: number;
  support: 'glo30' | 'aggregate';
};

export const geographyMarkup = `
  <dialog id="geographic-lens" aria-labelledby="geographic-heading">
    <div class="modal-heading">
      <h2 id="geographic-heading">Geographic Lens</h2>
      <form method="dialog"><button class="chip" autofocus>Close</button></form>
    </div>
    <div id="geo-content" aria-live="polite">Loading terrain construction…</div>
  </dialog>`;

function locationOnMap(lon: number, lat: number, [west, south, east, north]: Bounds) {
  return [160 * (lon - west) / (east - west), 144 * (north - lat) / (north - south)] as const;
}

function endOfRay(camera: Viewpoint, angle: number, metres: number, bounds: Bounds) {
  const phi = camera.latitude * Math.PI / 180;
  const scale = Math.sqrt(1 - .00669437999014 * Math.sin(phi) ** 2);
  const metresEast = Math.PI / 180 * 6378137 * Math.cos(phi) / scale;
  const metresNorth = Math.PI / 180 * 6378137 * (1 - .00669437999014) / scale ** 3;
  const azimuth = angle * Math.PI / 180;
  return locationOnMap(camera.longitude + metres * Math.sin(azimuth) / metresEast,
    camera.latitude + metres * Math.cos(azimuth) / metresNorth, bounds);
}

function overview(profile: Profile) {
  const {camera, bounds} = profile;
  const at = locationOnMap(camera.longitude, camera.latitude, bounds);
  const bearings = [camera.bearing-camera.fov/2, camera.bearing, camera.bearing+camera.fov/2];
  const wedge = Array.from({length: 17}, (_, i) =>
    endOfRay(camera, bearings[0]! + i*camera.fov/16, profile.maxDistanceM, bounds).join(','));
  const axis = endOfRay(camera, camera.bearing, (profile.section.length-1)*profile.sectionStepM, bounds);
  return `<svg viewBox="0 0 160 144" role="img" aria-label="North-up elevation overview with camera, view sector and centre-line section">
    <image href="./geography/overview.webp" width="160" height="144"/>
    <polygon points="${at.join(',')} ${wedge.join(' ')}" fill="#ffeac175" stroke="#fff3d4" stroke-width="1"/>
    <path d="M${at.join(',')} L${axis.join(',')}" stroke="#fff7df" stroke-dasharray="3 2" fill="none"/>
    <circle cx="${at[0]}" cy="${at[1]}" r="3" fill="#26372c" stroke="#fff7df"/>
    <text x="146" y="12" text-anchor="middle" fill="#17271e" font-size="8">N ↑</text>
  </svg>`;
}

function section(profile: Profile) {
  const startX = 44, endX = 352, top = 15, bottom = 105;
  const range = Math.ceil(profile.elevationRangeM[1] / 500) * 500;
  const x = (distance: number) => startX + (endX-startX) * distance/profile.maxDistanceM;
  const y = (height: number) => bottom - (bottom-top) * height/range;
  const points = profile.section.map((height, i) => `${x(i * profile.sectionStepM)},${y(height)}`);
  const marks = Array.from({length: range/500+1}, (_, i) => {
    const metres = i*500, py = y(metres);
    return `<path d="M${startX} ${py}H${endX}" stroke="#9eaa974d"/><text x="39" y="${py+3}" text-anchor="end">${metres}</text>`;
  }).join('');
  return `<svg viewBox="0 0 360 133" role="img" aria-label="Surface elevation in metres along the camera bearing, with distance in kilometres">
    <g fill="#4a5949" font-size="10">${marks}
      ${[0, 6, 12, 18].map(km => `<text x="${x(km*1000)}" y="122" text-anchor="${km===18?'end':'middle'}">${km} km</text>`).join('')}
    </g>
    <polyline points="${points.join(' ')}" stroke="#365241" stroke-width="2" fill="none"/>
    <circle cx="${startX}" cy="${y(profile.camera.elevationM)}" r="3" fill="#925e36"/>
  </svg>`;
}

function landscapeComparison(profile: Profile) {
  const [width,height] = profile.dimensions;
  const line = profile.horizon.map(([y], i) => {
    const x = width*(i+.5)/profile.horizon.length;
    return `${x},${y*height}`;
  }).join(' ');
  return `<figure class="geo-comparison">
    <div class="geo-plate" style="aspect-ratio:${width}/${height}">
      <img src="${landscapeSource()}" width="${width}" height="${height}" alt="Illustrated valley from the reconstruction camera">
      <svg viewBox="0 0 ${width} ${height}" class="geo-horizon" role="img" aria-label="DEM-derived visible horizon, aligned to the illustrated landscape">
        <polygon points="${line} ${width},${height} 0,${height}" fill="#27382f"/>
        <polyline points="${line}" stroke="#fff1ba" stroke-width="4" fill="none"/>
      </svg>
    </div>
    <figcaption class="geo-control">
      <label for="terrain-reveal">Reveal DEM horizon</label>
      <input id="terrain-reveal" type="range" min="0" max="100" step="5" value="0">
      <output id="terrain-reveal-value" for="terrain-reveal">0%</output>
    </figcaption>
  </figure>`;
}

function details(profile: Profile) {
  const {camera, bounds} = profile;
  const [west,south,east,north] = bounds;
  const source = profile.support === 'glo30'
    ? 'Copernicus GLO-30, approximately 30 m source spacing. The DEM measures a surface that can include canopy.'
    : 'Copernicus GLO-30 means on a 32 × 32 grid (about 720 × 690 m). Interpolation cannot resolve individual cliffs or summits.';
  const farthest = Math.max(...profile.horizon.map(([,distance]) => distance));
  const nearest = Math.min(...profile.horizon.map(([,distance]) => distance));
  return `${landscapeComparison(profile)}
    <div class="geo-figures">
      <figure>${overview(profile)}<figcaption>Camera and view sector</figcaption></figure>
      <figure>${section(profile)}<figcaption>Centre line at ${camera.bearing}° true · elevation in metres</figcaption></figure>
    </div>
    <p class="geo-caption">${Math.abs(camera.latitude).toFixed(3)}° S · ${camera.longitude.toFixed(3)}° E · approximately ${Math.round(camera.elevationM)} m elevation. Bearing ${camera.bearing}° true · ${camera.fov}° horizontal field of view · ${camera.pitch}° pitch · 1× vertical scale.</p>
    <p class="geo-caption">The visible horizon across this view is roughly ${(nearest/1000).toFixed(1)}–${(farthest/1000).toFixed(1)} km from the camera. The study window spans ${west.toFixed(3)}–${east.toFixed(3)}° E and ${Math.abs(north).toFixed(3)}–${Math.abs(south).toFixed(3)}° S.</p>
    <dl class="geo-evidence">
      <dt>Externally sourced elevation</dt><dd>${source}</dd>
      <dt>Derived terrain geometry</dt><dd>Projection and occlusion from a virtual camera. The centre-line section includes terrain hidden behind nearer slopes.</dd>
      <dt>Simulated vegetation</dt><dd>Seasonal growth responds to the replay. Individual plant positions and flowering are illustrative.</dd>
      <dt>Illustrative visual detail</dt><dd>Image-generated sandstone, scrub and cloud materials are registered to the derived skyline and shaded using the frozen terrain depth. These details interpret the geometry. The overview shows the study window, with the Eerste River valley opening toward Stellenbosch.</dd>
    </dl>
    <p class="geo-caption">Produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.</p>
    <p class="geo-caption"><a href="https://registry.opendata.aws/copernicus-dem/">Elevation data and licence</a> · <a href="https://www.capenature.co.za/uploads/files/Reserves/CapeNature-Jonkershoek-2025.pdf">CapeNature reserve map</a></p>`;
}

export function installGeographicLens(dialog: HTMLDialogElement, button: HTMLButtonElement, onChange: () => void) {
  let loaded = false;
  const content = dialog.querySelector<HTMLElement>('#geo-content')!;
  button.addEventListener('click', async () => {
    dialog.showModal();
    button.setAttribute('aria-expanded', 'true');
    onChange();
    if (loaded) return;
    content.textContent = 'Loading terrain construction…';
    try {
      const response = await fetch(new URL('./geography/profile.json', document.baseURI));
      if (!response.ok) throw new Error('Terrain profile unavailable');
      const profile = await response.json() as Profile;
      content.innerHTML = details(profile);
      const reveal = content.querySelector<HTMLInputElement>('#terrain-reveal')!;
      const overlay = content.querySelector<SVGElement>('.geo-horizon')!;
      const output = content.querySelector<HTMLOutputElement>('#terrain-reveal-value')!;
      reveal.addEventListener('input', () => {
        overlay.style.opacity = String(reveal.valueAsNumber/100);
        output.value = `${reveal.value}%`;
      });
      loaded = true;
    } catch {
      content.textContent = 'The terrain profile is unavailable. Close the lens and reopen it to retry.';
    }
  });
  dialog.addEventListener('close', () => {
    button.setAttribute('aria-expanded', 'false');
    onChange();
    button.focus();
  });
}
