const paths = {
  play:'<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>',
  pause:'<path d="M9 5v14m6-14v14"/>',
  previous:'<path d="m15 6-6 6 6 6"/>',
  next:'<path d="m9 6 6 6-6 6"/>',
  fullscreen:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  shrink:'<path d="M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5"/>',
  hide:'<rect x="3.5" y="5" width="17" height="14" rx="1"/><path d="M4 15h16m-12-5h4"/>',
  restore:'<rect x="3.5" y="5" width="17" height="14" rx="1"/><path d="M4 14h16m-10 2.5h4"/>',
  lens:'<circle cx="10.5" cy="10.5" r="5.6"/><path d="m15 15 4.5 4.5M8 10.5h5m-2.5-2.5v5"/>',
  reset:'<path d="M4.5 9A7.8 7.8 0 1 1 5 17M4 4v5h5"/>',
  download:'<path d="M12 3.5v11m-4-4 4 4 4-4M5 15v4h14v-4"/>',
  info:'<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5m0-8v.1"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  north:'<path d="M12 20V4m-5 5 5-5 5 5"/>',
  northeast:'<path d="M6 18 18 6M6 6h12v12"/>',
  contour:'<path d="m3 17 4-6 3 2 4-8 7 12z"/>',
} as const;
export type Icon=keyof typeof paths;
export function icon(name:Icon) {
  return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[name]}</svg>`;
}
