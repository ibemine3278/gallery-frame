/* Gallery Frame — Crisp SF-Symbols-inspired SVG vector icons (zero emojis). */
(() => {
  'use strict';

  const PATHS = {
    photos: '<rect x="3" y="4.5" width="18" height="15" rx="3.2"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M3.5 16.5l4.8-4.6a1.5 1.5 0 0 1 2.1 0l3.1 3 2.4-2.3a1.5 1.5 0 0 1 2.1 0l2.5 2.5"/>',
    photosFill: '<rect x="3" y="4.5" width="18" height="15" rx="3.2" fill="currentColor" fill-opacity="0.2"/><rect x="3" y="4.5" width="18" height="15" rx="3.2"/><circle cx="8.5" cy="9.5" r="1.7" fill="currentColor"/><path d="M3.5 16.5l4.8-4.6a1.5 1.5 0 0 1 2.1 0l3.1 3 2.4-2.3a1.5 1.5 0 0 1 2.1 0l2.5 2.5"/>',
    collections: '<rect x="3.5" y="3.5" width="7.2" height="7.2" rx="2"/><rect x="13.3" y="3.5" width="7.2" height="7.2" rx="2"/><rect x="3.5" y="13.3" width="7.2" height="7.2" rx="2"/><rect x="13.3" y="13.3" width="7.2" height="7.2" rx="2"/>',
    collectionsFill: '<rect x="3.5" y="3.5" width="7.2" height="7.2" rx="2" fill="currentColor" fill-opacity="0.22"/><rect x="13.3" y="3.5" width="7.2" height="7.2" rx="2" fill="currentColor" fill-opacity="0.22"/><rect x="3.5" y="13.3" width="7.2" height="7.2" rx="2" fill="currentColor" fill-opacity="0.22"/><rect x="13.3" y="13.3" width="7.2" height="7.2" rx="2" fill="currentColor" fill-opacity="0.22"/><rect x="3.5" y="3.5" width="7.2" height="7.2" rx="2"/><rect x="13.3" y="3.5" width="7.2" height="7.2" rx="2"/><rect x="3.5" y="13.3" width="7.2" height="7.2" rx="2"/><rect x="13.3" y="13.3" width="7.2" height="7.2" rx="2"/>',
    creative: '<circle cx="12" cy="12" r="8.8"/><path d="M14.31 8l5.14 8.9M9.69 8h10.28M7.38 12l5.14-8.9M9.69 16L4.55 7.1M14.31 16H4.03M16.62 12l-5.14 8.9"/>',
    creativeFill: '<circle cx="12" cy="12" r="8.8" fill="currentColor" fill-opacity="0.18"/><circle cx="12" cy="12" r="8.8"/><path d="M14.31 8l5.14 8.9M9.69 8h10.28M7.38 12l5.14-8.9M9.69 16L4.55 7.1M14.31 16H4.03M16.62 12l-5.14 8.9"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.6"/><path d="M15.8 15.8l4.3 4.3"/>',
    settings: '<circle cx="12" cy="12" r="3.1"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    avatar: '<circle cx="12" cy="8.4" r="3.6"/><path d="M5.2 19.4c1.5-3.1 4-4.7 6.8-4.7s5.3 1.6 6.8 4.7"/>',
    sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/>',
    moon: '<path d="M20.2 14.7A8.3 8.3 0 0 1 9.3 3.8a8.3 8.3 0 1 0 10.9 10.9z"/>',
    sliders: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/><circle cx="9" cy="6.5" r="2.1" fill="currentColor"/><circle cx="15.5" cy="12" r="2.1" fill="currentColor"/><circle cx="10.5" cy="17.5" r="2.1" fill="currentColor"/>',
    gridDense: '<rect x="3.5" y="3.5" width="4.5" height="4.5" rx="1"/><rect x="9.75" y="3.5" width="4.5" height="4.5" rx="1"/><rect x="16" y="3.5" width="4.5" height="4.5" rx="1"/><rect x="3.5" y="9.75" width="4.5" height="4.5" rx="1"/><rect x="9.75" y="9.75" width="4.5" height="4.5" rx="1"/><rect x="16" y="9.75" width="4.5" height="4.5" rx="1"/><rect x="3.5" y="16" width="4.5" height="4.5" rx="1"/><rect x="9.75" y="16" width="4.5" height="4.5" rx="1"/><rect x="16" y="16" width="4.5" height="4.5" rx="1"/>',
    gridComfy: '<rect x="3.5" y="3.5" width="7.2" height="7.2" rx="1.6"/><rect x="13.3" y="3.5" width="7.2" height="7.2" rx="1.6"/><rect x="3.5" y="13.3" width="7.2" height="7.2" rx="1.6"/><rect x="13.3" y="13.3" width="7.2" height="7.2" rx="1.6"/>',
    plus: '<path d="M12 4.5v15M4.5 12h15"/>',
    folder: '<path d="M3.5 7.2A2.2 2.2 0 0 1 5.7 5h3.9l2 2.1h6.7a2.2 2.2 0 0 1 2.2 2.2v7.8a2.2 2.2 0 0 1-2.2 2.2H5.7a2.2 2.2 0 0 1-2.2-2.2V7.2z"/>',
    folderPlus: '<path d="M3.5 7.2A2.2 2.2 0 0 1 5.7 5h3.9l2 2.1h6.7a2.2 2.2 0 0 1 2.2 2.2v7.8a2.2 2.2 0 0 1-2.2 2.2H5.7a2.2 2.2 0 0 1-2.2-2.2V7.2z"/><path d="M12 10.5v5.4M9.3 13.2h5.4"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    checkCircle: '<circle cx="12" cy="12" r="8.8"/><path d="M8.3 12.3l2.5 2.5 5.2-5.3"/>',
    checkCircleFill: '<circle cx="12" cy="12" r="9.2" fill="currentColor" stroke="none"/><path d="M8.3 12.3l2.5 2.5 5.2-5.3" stroke="#fff" stroke-width="2.2"/>',
    close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    chevronLeft: '<path d="M14.8 5.5L8.3 12l6.5 6.5"/>',
    chevronRight: '<path d="M9.2 5.5l6.5 6.5-6.5 6.5"/>',
    chevronUp: '<path d="M5.5 14.8L12 8.3l6.5 6.5"/>',
    chevronDown: '<path d="M5.5 9.2L12 15.7l6.5-6.5"/>',
    more: '<circle cx="6" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
    heart: '<path d="M12 20.2s-7.2-4.5-8.6-9.1A5 5 0 0 1 12 6.8a5 5 0 0 1 8.6 4.3c-1.4 4.6-8.6 9.1-8.6 9.1z"/>',
    heartFill: '<path d="M12 20.2s-7.2-4.5-8.6-9.1A5 5 0 0 1 12 6.8a5 5 0 0 1 8.6 4.3c-1.4 4.6-8.6 9.1-8.6 9.1z" fill="currentColor"/>',
    playFill: '<path d="M7.5 5.4c0-1 1.1-1.6 2-1.1l10.2 6.6c.8.5.8 1.7 0 2.2L9.5 19.7c-.9.5-2-.1-2-1.1V5.4z" fill="currentColor" stroke="none"/>',
    pauseFill: '<rect x="6.8" y="5" width="3.6" height="14" rx="1.3" fill="currentColor" stroke="none"/><rect x="13.6" y="5" width="3.6" height="14" rx="1.3" fill="currentColor" stroke="none"/>',
    video: '<rect x="3" y="6.2" width="12.5" height="11.6" rx="2.5"/><path d="M15.5 10.2l5-2.8v9.2l-5-2.8"/>',
    volumeOn: '<path d="M11 5.5L6.8 9H3.8v6h3L11 18.5V5.5z"/><path d="M15 9.2a4.2 4.2 0 0 1 0 5.6M17.8 6.8a7.8 7.8 0 0 1 0 10.4"/>',
    volumeOff: '<path d="M11 5.5L6.8 9H3.8v6h3L11 18.5V5.5z"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>',
    pip: '<rect x="3" y="4.5" width="18" height="15" rx="2.6"/><rect x="11.5" y="11.2" width="7.2" height="5.5" rx="1.3" fill="currentColor" fill-opacity="0.35"/>',
    externalPlay: '<path d="M14 4.5h5.5V10M19.5 4.5L11 13"/><path d="M19 14v3.8a2.2 2.2 0 0 1-2.2 2.2H6.2A2.2 2.2 0 0 1 4 17.8V7.2A2.2 2.2 0 0 1 6.2 5H10"/>',
    hdr: '<circle cx="12" cy="12" r="3.6"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
    mapPin: '<path d="M12 21s6.5-5.8 6.5-11A6.5 6.5 0 1 0 5.5 10c0 5.2 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    map: '<path d="M3.5 6.2l5.6-2.2 5.8 2.2 5.6-2.2v13.8l-5.6 2.2-5.8-2.2-5.6 2.2V6.2z"/><path d="M9.1 4v13.8M14.9 6.2V20"/>',
    trash: '<path d="M4.5 6.8h15M9.2 6.8V4.8c0-.7.6-1.3 1.3-1.3h3c.7 0 1.3.6 1.3 1.3v2M6.8 6.8l.9 12.1a2 2 0 0 0 2 1.8h4.6a2 2 0 0 0 2-1.8l.9-12.1"/><path d="M10 10.8v5.8M14 10.8v5.8"/>',
    restore: '<path d="M4.5 9.5h10a5 5 0 0 1 0 10H9"/><path d="M8.5 5.5l-4 4 4 4"/>',
    pin: '<path d="M14.5 4.2l5.3 5.3-2.2 2.2-1.6-.4-3.6 3.6.4 3.1-1.6 1.6-3.9-3.9-3.8 3.8M9.3 15.7L4.4 10.8l1.6-1.6 3.1.4 3.6-3.6-.4-1.6 2.2-2.2z"/>',
    eye: '<path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    eyeOff: '<path d="M3.5 3.5l17 17M9.9 5.9A9.6 9.6 0 0 1 12 5.8c6 0 9.5 6.2 9.5 6.2a16.8 16.8 0 0 1-3.4 4.3M6.2 7.8A16.3 16.3 0 0 0 2.5 12S6 18.2 12 18.2c1.4 0 2.7-.3 3.9-.8"/><path d="M10 10a2.8 2.8 0 0 0 4 4"/>',
    edit: '<path d="M15.8 4.4a2.1 2.1 0 0 1 3 3L8.2 18l-4.2 1 1-4.2L15.8 4.4z"/>',
    cover: '<rect x="3" y="4.5" width="18" height="15" rx="3"/><circle cx="8.2" cy="9.2" r="1.4"/><path d="M3.5 16l4.4-4.2a1.4 1.4 0 0 1 2 0l2.5 2.4"/><path d="M14.2 13.8l2 2 4-4.2"/>',
    info: '<circle cx="12" cy="12" r="8.8"/><path d="M12 11.2v5M12 7.8h.01"/>',
    share: '<path d="M12 15V4.2M8.2 8L12 4.2 15.8 8"/><path d="M5 13.5v4.8A2.2 2.2 0 0 0 7.2 20.5h9.6a2.2 2.2 0 0 0 2.2-2.2v-4.8"/>',
    download: '<path d="M12 4.2V15M8.2 11.2L12 15l3.8-3.8"/><path d="M5 15.2v3.1a2.2 2.2 0 0 0 2.2 2.2h9.6a2.2 2.2 0 0 0 2.2-2.2v-3.1"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.2"/><path d="M15.5 8.5V6.2A2.2 2.2 0 0 0 13.3 4H6.2A2.2 2.2 0 0 0 4 6.2v7.1a2.2 2.2 0 0 0 2.2 2.2h2.3"/>',
    zoomIn: '<circle cx="10.8" cy="10.8" r="6.6"/><path d="M15.8 15.8l4.2 4.2M10.8 8.2v5.2M8.2 10.8h5.2"/>',
    zoomOut: '<circle cx="10.8" cy="10.8" r="6.6"/><path d="M15.8 15.8l4.2 4.2M8.2 10.8h5.2"/>',
    camera: '<path d="M3.5 8.5A2.3 2.3 0 0 1 5.8 6.2h2.1l1.5-2h5.2l1.5 2h2.1a2.3 2.3 0 0 1 2.3 2.3v8.8a2.3 2.3 0 0 1-2.3 2.3H5.8a2.3 2.3 0 0 1-2.3-2.3V8.5z"/><circle cx="12" cy="12.6" r="3.6"/>',
    clock: '<circle cx="12" cy="12" r="8.8"/><path d="M12 7.2V12l3.4 2"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M7.8 3.2v3.6M16.2 3.2v3.6M3.5 9.5h17"/>',
    tag: '<path d="M12.3 3.8H6A2.2 2.2 0 0 0 3.8 6v6.3c0 .6.2 1.1.6 1.5l6.8 6.8a2.2 2.2 0 0 0 3.1 0l6.3-6.3a2.2 2.2 0 0 0 0-3.1l-6.8-6.8a2.2 2.2 0 0 0-1.5-.6z"/><circle cx="8" cy="8" r="1.3" fill="currentColor"/>',
    shieldClean: '<path d="M12 3.2l7.2 2.8v5.5c0 4.8-3.1 8.1-7.2 9.5-4.1-1.4-7.2-4.7-7.2-9.5V6L12 3.2z"/><path d="M9 12l2 2 4.2-4.2"/>',
    convert: '<path d="M17.8 6.5A7.8 7.8 0 0 0 5.1 9.2M4.5 5.2v4.2h4.2"/><path d="M6.2 17.5a7.8 7.8 0 0 0 12.7-2.7M19.5 18.8v-4.2h-4.2"/>',
    phone: '<rect x="6.5" y="2.8" width="11" height="18.4" rx="2.6"/><path d="M10.5 5.5h3M11.2 18.3h1.6"/>',
    dslr: '<path d="M4 6.5V5a1 1 0 0 1 1-1h2.5M16.5 4H19a1 1 0 0 1 1 1v1.5M20 17.5V19a1 1 0 0 1-1 1h-2.5M7.5 20H5a1 1 0 0 1-1-1v-1.5"/><circle cx="12" cy="12" r="3.4"/>',
    refresh: '<path d="M19.2 12a7.2 7.2 0 1 1-2.1-5.1L19.5 9.2M19.5 4.8v4.4h-4.4"/>',
    sparkles: '<path d="M12 3.2l1.8 5.2 5.2 1.8-5.2 1.8L12 17.2l-1.8-5.2-5.2-1.8 5.2-1.8L12 3.2z"/><path d="M18.5 15.8l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8.8-2.1z"/>'
  };

  function icon(name, size = 20, cls = '') {
    const body = PATHS[name] || PATHS.photos;
    const extra = cls ? ` class="gf-icon ${cls}"` : ' class="gf-icon"';
    return `<svg${extra} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  function hydrateIcons(root = document) {
    root.querySelectorAll('[data-icon]').forEach((el) => {
      const name = el.dataset.icon;
      const size = Number(el.dataset.iconSize) || 20;
      el.innerHTML = icon(name, size);
    });
  }

  window.GFIcons = { icon, hydrateIcons, PATHS };
})();
