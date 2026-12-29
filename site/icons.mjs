const paths = {
  plus:'<path d="M5 12h14M12 5v14"/>',
  close:'<path d="M6 6l12 12M6 18 18 6"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  star:'<path d="m12 2.6 2.95 5.94 6.58.96-4.77 4.64 1.13 6.55-5.89-3.1-5.89 3.1 1.13-6.55L2.47 9.5l6.58-.96z"/>',
  right:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
  external:'<path d="M6 18 18 6M7 6h11v11"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  up:'<path d="m5 15 7-7 7 7"/>',
  chevron:'<path d="m9 6 6 6-6 6"/>',
  branch:'<circle cx="6" cy="5" r="2.5"/><circle cx="18" cy="7" r="2.5"/><circle cx="6" cy="19" r="2.5"/><path d="M6 7.5v9m0 0q0-3 6-3t6-4"/>',
  ballot:'<path d="m7.5 8 7-6 6 7-6 5H9zM5 11H3l-1 4v6h20v-6l-1-4h-2M2 15h20m-10-6 1.5 1 2.5-3.5"/>',
  agent:'<rect x="3" y="6.5" width="18" height="14" rx="4"/><path d="M12 6V3m-2 0h4M8.6 12v2m6.8-2v2M1 12v3m22-3v3"/>',
  copy:'<rect x="8" y="8" width="13" height="13" rx="2.5"/><path d="M5 16H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>',
  link:'<path d="m10 13 4-4m-5 7-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m0 10a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-1 1" transform="rotate(-90 12 12)"/>',
  code:'<path d="m8 6-6 6 6 6M16 6l6 6-6 6m-2-14-4 16"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
  history:'<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2"/>',
  refresh:'<path d="M3 12a9 9 0 0 1 16-5l2 3M21 4v6h-6M21 12a9 9 0 0 1-16 5l-2-3M3 20v-6h6"/>',
  book:'<path d="M12 6C9 3 5 3 2 4v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-7-1-10 2Zm0 0v15"/>',
  heart:'<path d="M12 21c-2-2-10-7-10-12a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 5-8 10-10 12Z"/>',
  inbox:'<path d="m2 13 3-9h14l3 9v7H2zm0 0h6q4 7 8 0h6"/>',
  idea:'<path d="M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9zM10 21h4"/>',
  keyboard:'<rect x="1.7" y="5" width="20.6" height="14" rx="3"/><path d="M5.5 9h.1m3.2 0h.1m3.2 0h.1m3.2 0h.1m3.2 0h.1M5.5 12h.1m3.2 0h.1m3.2 0h.1m3.2 0h.1m3.2 0h.1M8 15.5h8"/>',
  picture:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m5 20 9-9 7 7"/>',
  rocket:'<path d="M8 14C10 6 16 3 21 3c0 6-3 11-11 13Zm0-1-5-2 3-3 5 1m1 7 1 5 4-3-1-5M7 17c-2 0-4 2-4 4 3 0 4-1 4-4"/><circle cx="15.5" cy="8.5" r="1.5"/>',
  bug:'<rect x="6" y="6" width="12" height="15" rx="6"/><path d="m8 7-2-4m10 4 2-4M6 12h12M3 9l3 1m-3 4h3m-3 5 4-2M21 9l-3 1m3 4h-3m3 5-4-2m-5-5v9"/>',
  circle:'<circle cx="12" cy="12" r="9"/><path d="M12 16v-5m0-3h.01"/>',
  dialog:'<path d="M21 13a4 4 0 0 1-4 4H9l-6 4V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4Z"/><path d="M8 10h.1m3.9 0h.1m3.9 0h.1"/>',
  verified:'<circle cx="12" cy="12" r="9.2"/><path d="m8 12 3 3 5-6"/>',
  terminal:'<rect x="2" y="4" width="20" height="16" rx="3"/><path d="m6 9 3 3-3 3m6 0h5"/>',
  github:'<path fill="currentColor" stroke="none" d="M12 1a11.3 11.3 0 0 0-3.57 22.02c.56.1.77-.24.77-.55v-2.1c-3.14.68-3.8-1.34-3.8-1.34-.52-1.3-1.26-1.65-1.26-1.65-1.02-.7.08-.69.08-.69 1.13.08 1.72 1.16 1.72 1.16 1 1.72 2.63 1.22 3.27.93.1-.73.4-1.22.72-1.5-2.5-.3-5.14-1.26-5.14-5.6 0-1.23.44-2.24 1.17-3.03-.12-.3-.5-1.44.11-3 0 0 .95-.3 3.1 1.16A11 11 0 0 1 12 6.44q1.43 0 2.83.37c2.16-1.46 3.1-1.16 3.1-1.16.62 1.56.23 2.7.12 3a4.37 4.37 0 0 1 1.16 3.03c0 4.35-2.64 5.3-5.16 5.6.41.35.77 1.04.77 2.1v3.09c0 .31.2.66.78.55A11.3 11.3 0 0 0 12 1Z"/>'
}

export function icon(name, size=18) {
  return `<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">${paths[name]}</svg>`
}
