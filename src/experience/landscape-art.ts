// Both plates use the same camera-space frame and aspect ratio as the DEM.
const directory = './art/jonkershoek-refined';
export const landscapeDesktop = `${directory}.webp`;
export const landscapeMobile = `${directory}-mobile.webp`;
export const compactLandscape = matchMedia('(max-width: 640px)');

export function landscapeSource() {
  return compactLandscape.matches ? landscapeMobile : landscapeDesktop;
}
