/* ==========================================================================
   Gallery Frame — Authentic iOS Photos & Frame EXIF Studio Controller
   ========================================================================== */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const humanSize = (bytes) => {
    const n = Number(bytes) || 0;
    if (!n) return '—';
    return n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`;
  };
  const fmtDuration = (sec) => {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  };

  const state = {
    tab: 'photos', // 'photos' | 'collections' | 'creative'
    allItems: [],
    itemsById: new Map(),
    prefs: window.GFStorage.loadPrefs(),
    storageMode: 'web',
    needsPermission: false,
    photosLimit: 90,

    /* Tab Koleksi subview */
    showHiddenAlbums: false,
    openCollection: null, // { kind: 'folder'|'fav'|'video'|'map'|'hdr'|'trash', key: string, title: string }
    collectionMap: null,
    collectionMarkers: [],

    /* Tab Kreatif: Folder-First -> Normal View -> Long-Press Select Mode */
    creativeOpenFolder: null, // null = show folder grid; string = opened folder name (or '__all__')
    selectMode: false,
    selectedIds: new Set(),

    /* Search */
    searchQuery: '',
    searchFilters: new Set(),

    /* Fullscreen Viewer */
    viewerList: [],
    viewerIndex: -1,
    viewerZoom: 1,
    vidSpeedIdx: 1,
    vidSpeeds: [0.5, 1, 1.5, 2],
    miniMap: null,
    miniMapMarker: null,

    /* Frame EXIF Studio */
    studioBatchIds: [],
    studioMods: new Set(['camera', 'ai']),
    studioTemplate: null,
    studioRemoveGps: false,
    studioMap: null,
    studioMarker: null,
    catalogFilter: 'all',
    expandedDevices: new Set(),

    indexBusy: false,
    toastTimer: 0
  };

  function toast(msg) {
    const el = $('gfToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  /* ---- Theme & Appearance ---- */
  function applyThemeState() {
    const isDark = document.documentElement.dataset.theme === 'dark';
    const sw = $('switchDarkMode');
    if (sw) sw.checked = isDark;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#000000' : '#ffffff');
    window.GFStorage.syncSystemChrome?.(isDark);
  }

  function setDarkMode(enableDark) {
    const next = enableDark ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('gf-theme', next); } catch (_) {}
    applyThemeState();
  }

  function gridClass() {
    return state.prefs.gridDense ? 'media-grid media-Grid-dense' : 'media-grid';
  }

  /* ---- Helpers ---- */
  const isTrashed = (item) => Boolean(state.prefs.trashed[item.id]);
  const isFav = (item) => state.prefs.favorites.includes(item.id);
  const albumPref = (folder) => state.prefs.albums[folder] || {};
  const albumTitle = (folder) => albumPref(folder).alias || folder;
  const isHiddenFolder = (folder) => Boolean(albumPref(folder).hidden);

  function activeItems() {
    return state.allItems.filter((item) => !isTrashed(item));
  }

  function allKnownFolders(includeHidden = false) {
    const set = new Set(state.prefs.virtualAlbums || ['Frame Studio']);
    for (const item of activeItems()) {
      if (item.folder) set.add(item.folder);
    }
    return [...set]
      .filter((f) => includeHidden || !isHiddenFolder(f))
      .sort((a, b) => {
        const pinA = albumPref(a).pinned ? 1 : 0;
        const pinB = albumPref(b).pinned ? 1 : 0;
        if (pinA !== pinB) return pinB - pinA;
        if (a === 'Frame Studio') return -1;
        if (b === 'Frame Studio') return 1;
        return albumTitle(a).localeCompare(albumTitle(b), 'id');
      });
  }

  function getEnabledPhotoSources() {
    const folders = allKnownFolders(false);
    if (Array.isArray(state.prefs.photoSources) && state.prefs.photoSources.length) {
      const valid = state.prefs.photoSources.filter((f) => folders.includes(f));
      if (valid.length) return valid;
    }
    const cameraDefaults = folders.filter((f) => /dcim|camera|kamera|frame studio/i.test(f));
    return cameraDefaults.length ? cameraDefaults : folders;
  }

  function getPhotoTabItems() {
    const enabled = new Set(getEnabledPhotoSources());
    return activeItems().filter((item) => !isHiddenFolder(item.folder) && enabled.has(item.folder));
  }

  function formatDayGroup(ts) {
    const d = new Date(ts);
    const now = new Date();
    const same = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (same(d, now)) return 'Hari Ini';
    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    if (same(d, yest)) return 'Kemarin';
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  /* ========================================================================
     HEADER & BOTTOM NAVBAR SYNC (Simple, Clean, Zero Collision)
     ======================================================================== */
  function syncHeaderAndNav() {
    const leftWrap = document.querySelector('.ios-header-left');
    const backBtn = $('btnHeaderBack');
    const backLbl = $('headerBackLabel');
    const titleEl = $('headerTitle');
    const selToggle = $('btnHeaderSelectToggle');

    /* Menu context option ("Album Baru" shown when on Koleksi) */
    const onKoleksiHome = state.tab === 'collections' && !state.openCollection;
    $('menuNewAlbum').hidden = !onKoleksiHome;
    $('menuNewAlbumSep').hidden = !onKoleksiHome;

    if (state.tab === 'photos') {
      leftWrap.classList.remove('is-subview');
      backBtn.hidden = true;
      backBtn.classList.remove('is-folder-pill');
      titleEl.hidden = false;
      selToggle.hidden = true;
      titleEl.textContent = 'Foto';
    } else if (state.tab === 'collections') {
      backBtn.classList.remove('is-folder-pill');
      titleEl.hidden = false;
      if (state.openCollection) {
        leftWrap.classList.add('is-subview');
        backBtn.hidden = false;
        backLbl.textContent = 'Koleksi';
        selToggle.hidden = true;
        titleEl.textContent = state.openCollection.kind === 'folder' ? albumTitle(state.openCollection.key) : state.openCollection.title;
      } else {
        leftWrap.classList.remove('is-subview');
        backBtn.hidden = true;
        selToggle.hidden = true;
        titleEl.textContent = 'Koleksi';
      }
    } else if (state.tab === 'creative') {
      if (state.creativeOpenFolder) {
        /* Khusus Kreatif: nama folder diletakkan di dalam pil tombol kembali agar hemat ruang */
        leftWrap.classList.remove('is-subview');
        backBtn.hidden = false;
        backBtn.classList.add('is-folder-pill');
        backLbl.textContent = state.creativeOpenFolder === '__all__' ? 'Semua Foto' : albumTitle(state.creativeOpenFolder);
        titleEl.hidden = true;
        const hasPhotos = getCreativeFolderPhotos().length > 0;
        selToggle.hidden = !hasPhotos;
        selToggle.textContent = state.selectMode ? 'Selesai' : 'Pilih';
      } else {
        leftWrap.classList.remove('is-subview');
        backBtn.hidden = true;
        backBtn.classList.remove('is-folder-pill');
        titleEl.hidden = false;
        selToggle.hidden = true;
        titleEl.textContent = 'Kreatif';
      }
    }

    /* Update Tab Pill active state & filled SF icons */
    document.querySelectorAll('.ios-tab-item[data-nav]').forEach((btn) => {
      const nav = btn.dataset.nav;
      const active = nav === state.tab;
      btn.classList.toggle('active', active);
      const iconSlot = btn.querySelector('.ios-tab-icon');
      if (iconSlot) {
        const iconName = active ? `${nav}Fill` : nav;
        iconSlot.innerHTML = window.GFIcons.icon(iconName, 21);
      }
    });

    /* Swap between Tab Pill and Multi-Select Action Pill smoothly (never overlapping!) */
    const inSelect = state.tab === 'creative' && state.creativeOpenFolder && state.selectMode;
    $('mainTabPill').hidden = Boolean(inSelect);
    $('multiSelectPill').hidden = !inSelect;
    if (inSelect) {
      const cnt = state.selectedIds.size;
      $('selectCountBadge').textContent = String(cnt);
      $('btnOpenExifStudio').disabled = cnt === 0;
      const folderPhotos = getCreativeFolderPhotos();
      const allSelected = folderPhotos.length > 0 && folderPhotos.every((p) => state.selectedIds.has(p.id));
      $('btnSelectAll').textContent = allSelected ? 'Kosongkan' : 'Pilih Semua';
    }
  }

  /* ========================================================================
     LAZY THUMBNAIL OBSERVER (Zero OOM on Android — loads tiny 240px thumbs only when visible)
     ======================================================================== */
  const EMPTY_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const thumbObserver = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const img = entry.target;
          thumbObserver.unobserve(img);
          const item = state.itemsById.get(img.dataset.thumbId);
          if (!item) continue;
          window.GFStorage.resolveThumbnail(item).then((src) => {
            if (src && img.isConnected) img.src = src;
          });
        }
      }, { rootMargin: '360px 0px' })
    : null;

  function observeLazyThumbs(root = document) {
    root.querySelectorAll('img[data-thumb-id]').forEach((img) => {
      if (img.dataset.thumbLoaded === '1') return;
      const item = state.itemsById.get(img.dataset.thumbId);
      if (!item) return;
      if (item.thumbUrl) {
        img.src = item.thumbUrl;
        img.dataset.thumbLoaded = '1';
      } else if (item.source !== 'android' && item.type === 'image') {
        img.src = item.url;
        img.dataset.thumbLoaded = '1';
      } else if (thumbObserver) {
        thumbObserver.observe(img);
      } else {
        window.GFStorage.resolveThumbnail(item).then((src) => {
          if (src && img.isConnected) img.src = src;
        });
      }
    });
  }

  /* ========================================================================
     TILE RENDERING & INTERACTION (Normal Tap = Viewer, Long-Press = Multi-Select)
     ======================================================================== */
  function renderTileHTML(item, { showCheck = false } = {}) {
    const selected = showCheck && state.selectedIds.has(item.id);
    const fav = isFav(item);
    const isHdr = Boolean(item.meta?.isUltraHdr);
    const isVideo = item.type === 'video';
    const readySrc = item.thumbUrl || (item.source !== 'android' && !isVideo ? item.url : EMPTY_PIXEL);

    /* Never render <video> in grid tiles (crashes Android MediaCodec); always use lightweight <img> thumbnail! */
    const mediaTag = `<img src="${esc(readySrc)}" data-thumb-id="${esc(item.id)}" alt="${esc(item.name)}" loading="lazy" decoding="async" />`;

    return `
      <div class="media-tile ${selected ? 'selected' : ''}" data-item-id="${esc(item.id)}">
        ${mediaTag}
        <div class="tile-top-row">
          <div>${isHdr ? `<span class="tile-hdr-tag">HDR</span>` : ''}</div>
          <div>
            ${
              showCheck
                ? `<span class="tile-check-badge">${window.GFIcons.icon('check', 13)}</span>`
                : fav
                ? `<span class="tile-fav-dot">${window.GFIcons.icon('heartFill', 14)}</span>`
                : ''
            }
          </div>
        </div>
        ${
          isVideo
            ? `<div class="tile-bottom-row">
                 <span>${window.GFIcons.icon('playFill', 11)}</span>
                 <span>${item.duration ? fmtDuration(item.duration) : esc(window.FrameExifEngine.extOf(item.name).toUpperCase())}</span>
               </div>`
            : ''
        }
      </div>
    `;
  }

  function bindMediaGrid(container, itemList, { allowLongPressSelect = false, onPick = null } = {}) {
    if (!container) return;
    const byId = new Map(itemList.map((x) => [x.id, x]));

    container.querySelectorAll('.media-tile[data-item-id]').forEach((tile) => {
      const id = tile.dataset.itemId;
      let pressTimer = 0;
      let longPressed = false;
      let startX = 0;
      let startY = 0;

      if (allowLongPressSelect) {
        tile.addEventListener('pointerdown', (e) => {
          if (e.button && e.button !== 0) return;
          longPressed = false;
          startX = e.clientX;
          startY = e.clientY;
          pressTimer = setTimeout(() => {
            longPressed = true;
            try { navigator.vibrate?.(18); } catch (_) {}
            if (!state.selectMode) {
              state.selectMode = true;
              state.selectedIds.clear();
            }
            state.selectedIds.add(id);
            renderCreativeTab();
            syncHeaderAndNav();
          }, 380);
        });

        tile.addEventListener('pointermove', (e) => {
          if (Math.abs(e.clientX - startX) > 12 || Math.abs(e.clientY - startY) > 12) {
            clearTimeout(pressTimer);
          }
        });

        ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => {
          tile.addEventListener(ev, () => clearTimeout(pressTimer));
        });

        tile.addEventListener('contextmenu', (e) => {
          e.preventDefault();
        });
      }

      tile.addEventListener('click', (e) => {
        if (longPressed) {
          longPressed = false;
          e.preventDefault();
          return;
        }
        const item = byId.get(id);
        if (!item) return;
        if (onPick) {
          onPick(item);
          return;
        }
        if (allowLongPressSelect && state.selectMode) {
          if (state.selectedIds.has(id)) state.selectedIds.delete(id);
          else state.selectedIds.add(id);
          tile.classList.toggle('selected', state.selectedIds.has(id));
          syncHeaderAndNav();
          return;
        }
        const idx = itemList.findIndex((x) => x.id === id);
        if (idx >= 0) openViewer(itemList, idx);
      });
    });
    observeLazyThumbs(container);
  }

  /* ========================================================================
     TAB 1: FOTO (Paginated for 60fps Zero-OOM Scroll on Real Phones)
     ======================================================================== */
  function renderPhotosTab() {
    const allMatching = getPhotoTabItems();
    const items = allMatching.slice(0, state.photosLimit);
    const wrap = $('photosTimelineContainer');

    if (!items.length) {
      wrap.innerHTML = `
        <div class="ios-empty">
          <div class="ios-empty-icon">${window.GFIcons.icon('photos', 40)}</div>
          <h3>Belum Ada Foto</h3>
          <p>${state.needsPermission ? 'Berikan izin akses media melalui menu Pengaturan di kanan atas.' : 'Buka menu titik tiga di kanan atas → Pengaturan untuk memilih folder perangkat.'}</p>
          <button type="button" class="ios-pill-action" id="btnEmptyOpenSettings">Buka Pengaturan</button>
        </div>
      `;
      $('btnEmptyOpenSettings')?.addEventListener('click', openSettingsSheet);
      return;
    }

    const groups = new Map();
    for (const item of items) {
      const label = formatDayGroup(item.dateModified);
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(item);
    }

    wrap.innerHTML = [...groups.entries()]
      .map(
        ([dayLabel, groupItems]) => `
        <div class="date-group">
          <div class="date-group-head">
            <span class="date-group-title">${esc(dayLabel)}</span>
            <span class="date-group-count">${groupItems.length}</span>
          </div>
          <div class="${gridClass()}">
            ${groupItems.map((it) => renderTileHTML(it)).join('')}
          </div>
        </div>
      `
      )
      .join('');

    bindMediaGrid(wrap, allMatching);
  }

  /* ========================================================================
     TAB 2: KOLEKSI (Smart Collections + All Folders + Cover/Rename/Map)
     ======================================================================== */
  function renderCollectionsTab() {
    if (state.openCollection) {
      $('collectionsHomeView').hidden = true;
      $('collectionDetailView').hidden = false;
      renderOpenCollectionDetail();
      return;
    }
    $('collectionsHomeView').hidden = false;
    $('collectionDetailView').hidden = true;

    const live = activeItems();
    const smarts = [
      { kind: 'fav', title: 'Favorit', count: live.filter(isFav).length, icon: 'heartFill', cls: 'fav' },
      { kind: 'video', title: 'Video', count: live.filter((x) => x.type === 'video').length, icon: 'video', cls: '' },
      { kind: 'map', title: 'Peta Lokasi', count: live.filter((x) => x.meta && Number.isFinite(x.meta.lat) && Number.isFinite(x.meta.lon)).length, icon: 'map', cls: 'map' },
      { kind: 'hdr', title: 'Ultra HDR', count: live.filter((x) => x.meta?.isUltraHdr).length, icon: 'hdr', cls: '' },
      { kind: 'trash', title: 'Baru Dihapus', count: state.allItems.filter(isTrashed).length, icon: 'trash', cls: 'trash' }
    ];

    $('smartCollectionsGrid').innerHTML = smarts
      .map(
        (s) => `
        <div class="ios-smart-item" data-smart="${s.kind}">
          <span class="ios-smart-icon ${s.cls}">${window.GFIcons.icon(s.icon, 20)}</span>
          <div class="ios-smart-copy">
            <strong>${esc(s.title)}</strong>
            <span>${s.count}</span>
          </div>
        </div>
      `
      )
      .join('');

    $('smartCollectionsGrid').querySelectorAll('[data-smart]').forEach((el) => {
      el.addEventListener('click', () => {
        const s = smarts.find((x) => x.kind === el.dataset.smart);
        if (s) {
          state.openCollection = { kind: s.kind, key: s.kind, title: s.title };
          syncHeaderAndNav();
          renderCollectionsTab();
        }
      });
    });

    const hiddenCount = allKnownFolders(true).filter(isHiddenFolder).length;
    const btnHidden = $('btnToggleHiddenAlbums');
    btnHidden.hidden = hiddenCount === 0 && !state.showHiddenAlbums;
    btnHidden.textContent = state.showHiddenAlbums ? 'Sembunyikan' : `Tersembunyi (${hiddenCount})`;

    const folders = allKnownFolders(state.showHiddenAlbums);
    $('albumsGrid').innerHTML = folders.map((folder) => renderAlbumCardHTML(folder, live, true)).join('');
    bindAlbumCards($('albumsGrid'), (folder) => {
      state.openCollection = { kind: 'folder', key: folder, title: albumTitle(folder) };
      syncHeaderAndNav();
      renderCollectionsTab();
    });
  }

  function renderAlbumCardHTML(folder, liveItems, showMenuBtn = true) {
    const folderItems = liveItems.filter((x) => x.folder === folder);
    const pref = albumPref(folder);
    const coverItem = (pref.coverId && liveItems.find((x) => x.id === pref.coverId)) || folderItems[0] || null;
    const hidden = isHiddenFolder(folder);
    const coverSrc = coverItem ? (coverItem.thumbUrl || (coverItem.source !== 'android' && coverItem.type === 'image' ? coverItem.url : EMPTY_PIXEL)) : '';
    const coverHtml = coverItem
      ? `<img src="${esc(coverSrc)}" data-thumb-id="${esc(coverItem.id)}" alt="${esc(albumTitle(folder))}" loading="lazy" decoding="async" />`
      : `<div class="album-empty-cover">${window.GFIcons.icon('folder', 32)}</div>`;

    return `
      <div class="album-card" data-album="${esc(folder)}" style="${hidden ? 'opacity:0.55;' : ''}">
        <div class="album-cover-wrap">
          ${coverHtml}
          <div class="album-overlay-btns">
            ${pref.pinned ? `<span class="album-mini-circle">${window.GFIcons.icon('pin', 13)}</span>` : '<span></span>'}
            ${
              showMenuBtn
                ? `<button type="button" class="album-mini-circle" data-album-menu="${esc(folder)}" aria-label="Kelola Album">
                     ${window.GFIcons.icon('more', 15)}
                   </button>`
                : ''
            }
          </div>
        </div>
        <div class="album-meta">
          <strong>${esc(albumTitle(folder))}</strong>
          <span>${folderItems.length}</span>
        </div>
      </div>
    `;
  }

  function bindAlbumCards(container, onOpen) {
    if (!container) return;
    container.querySelectorAll('[data-album-menu]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openAlbumManageSheet(btn.dataset.albumMenu);
      });
    });
    container.querySelectorAll('.album-card[data-album]').forEach((card) => {
      card.addEventListener('click', () => onOpen(card.dataset.album));
    });
    observeLazyThumbs(container);
  }

  function getOpenCollectionItems() {
    const col = state.openCollection;
    if (!col) return [];
    if (col.kind === 'trash') return state.allItems.filter(isTrashed);
    const live = activeItems();
    if (col.kind === 'folder') return live.filter((x) => x.folder === col.key);
    if (col.kind === 'fav') return live.filter(isFav);
    if (col.kind === 'video') return live.filter((x) => x.type === 'video');
    if (col.kind === 'hdr') return live.filter((x) => x.meta?.isUltraHdr);
    if (col.kind === 'map') return live.filter((x) => x.meta && Number.isFinite(x.meta.lat) && Number.isFinite(x.meta.lon));
    return [];
  }

  function renderOpenCollectionDetail() {
    const col = state.openCollection;
    if (!col) return;
    const items = getOpenCollectionItems();
    const ctxBar = $('collectionContextBar');
    ctxBar.hidden = true;
    ctxBar.innerHTML = '';

    if (col.kind === 'folder') {
      ctxBar.hidden = false;
      ctxBar.innerHTML = `<button type="button" class="ios-text-btn" id="btnSubManageAlbum">Kelola Album</button>`;
      $('btnSubManageAlbum').onclick = () => openAlbumManageSheet(col.key);
    } else if (col.kind === 'trash' && items.length) {
      ctxBar.hidden = false;
      ctxBar.innerHTML = `
        <button type="button" class="ios-text-btn" id="btnRestoreAllTrash">Pulihkan Semua</button>
        <button type="button" class="ios-text-btn danger" id="btnEmptyTrash">Kosongkan</button>
      `;
      $('btnRestoreAllTrash').onclick = () => {
        state.prefs.trashed = {};
        window.GFStorage.savePrefs(state.prefs);
        renderAll();
        toast('Semua media dipulihkan.');
      };
      $('btnEmptyTrash').onclick = async () => {
        if (!confirm(`Hapus permanen ${items.length} item?`)) return;
        for (const it of items) {
          await window.GFStorage.permanentlyDeleteItem(it);
          delete state.prefs.trashed[it.id];
        }
        state.allItems = state.allItems.filter((x) => !items.includes(x));
        window.GFStorage.savePrefs(state.prefs);
        renderAll();
        toast('Baru Dihapus dikosongkan.');
      };
    }

    const mapWrap = $('collectionMapWrap');
    if (col.kind === 'map') {
      mapWrap.hidden = false;
      setTimeout(() => renderCollectionPhotoMap(items), 50);
    } else {
      mapWrap.hidden = true;
    }

    const detailGrid = $('collectionDetailGrid');
    if (!items.length) {
      detailGrid.innerHTML = `
        <div class="ios-empty">
          <div class="ios-empty-icon">${window.GFIcons.icon('folder', 38)}</div>
          <h3>Kosong</h3>
          <p>Belum ada media di koleksi ini.</p>
        </div>
      `;
      return;
    }
    detailGrid.innerHTML = `<div class="${gridClass()}">${items.map((it) => renderTileHTML(it)).join('')}</div>`;
    bindMediaGrid(detailGrid, items);
  }

  function renderCollectionPhotoMap(gpsItems) {
    if (!window.maplibregl) return;
    if (!state.collectionMap) {
      try {
        state.collectionMap = new window.maplibregl.Map({
          container: 'collectionPhotoMap',
          style: 'https://tiles.openfreemap.org/styles/liberty',
          center: [113.9, -2.5],
          zoom: 3.5
        });
      } catch (_) { return; }
    } else {
      state.collectionMap.resize();
    }
    state.collectionMarkers.forEach((m) => m.remove());
    state.collectionMarkers = [];
    if (!gpsItems.length) return;

    const bounds = new window.maplibregl.LngLatBounds();
    gpsItems.forEach((item, idx) => {
      const el = document.createElement('div');
      el.className = 'photo-map-marker';
      el.innerHTML = `<img src="${esc(item.url)}" alt="" />`;
      el.addEventListener('click', () => openViewer(gpsItems, idx));
      const marker = new window.maplibregl.Marker({ element: el }).setLngLat([item.meta.lon, item.meta.lat]).addTo(state.collectionMap);
      state.collectionMarkers.push(marker);
      bounds.extend([item.meta.lon, item.meta.lat]);
    });
    if (gpsItems.length === 1) state.collectionMap.easeTo({ center: [gpsItems[0].meta.lon, gpsItems[0].meta.lat], zoom: 12 });
    else state.collectionMap.fitBounds(bounds, { padding: 48, maxZoom: 13 });
  }

  /* ---- Album Manage & Cover Picker ---- */
  function openAlbumManageSheet(folder) {
    const pref = albumPref(folder);
    $('albumManageTitle').textContent = albumTitle(folder);
    const actions = [
      { id: 'cover', label: 'Atur Sampul Album', icon: 'cover' },
      ...(pref.coverId ? [{ id: 'resetCover', label: 'Kembalikan Sampul Otomatis', icon: 'refresh' }] : []),
      { id: 'rename', label: 'Ubah Nama Album', icon: 'edit' },
      { id: 'pin', label: pref.pinned ? 'Lepas Sematan' : 'Sematkan ke Atas', icon: 'pin' },
      { id: 'hide', label: pref.hidden ? 'Tampilkan Kembali Folder' : 'Sembunyikan Folder', icon: pref.hidden ? 'eye' : 'eyeOff', danger: !pref.hidden }
    ];

    const card = $('albumManageActions');
    card.innerHTML = actions
      .map(
        (a) => `
        <button type="button" class="ios-row-btn ${a.danger ? 'danger' : ''}" data-am-act="${a.id}">
          <span>${esc(a.label)}</span>
          ${window.GFIcons.icon(a.icon, 18)}
        </button>
      `
      )
      .join('');

    const ensure = () => {
      if (!state.prefs.albums[folder]) state.prefs.albums[folder] = {};
      return state.prefs.albums[folder];
    };

    card.querySelectorAll('[data-am-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.amAct;
        $('albumManageSheet').hidden = true;
        if (act === 'rename') {
          const next = prompt(`Nama tampilan untuk "${folder}":`, pref.alias || folder);
          if (next === null) return;
          ensure().alias = next.trim();
          window.GFStorage.savePrefs(state.prefs);
          renderAll();
        } else if (act === 'cover') {
          openCoverPicker(folder);
        } else if (act === 'resetCover') {
          delete ensure().coverId;
          window.GFStorage.savePrefs(state.prefs);
          renderAll();
        } else if (act === 'pin') {
          ensure().pinned = !pref.pinned;
          window.GFStorage.savePrefs(state.prefs);
          renderAll();
        } else if (act === 'hide') {
          ensure().hidden = !pref.hidden;
          window.GFStorage.savePrefs(state.prefs);
          if (state.openCollection?.key === folder && ensure().hidden) state.openCollection = null;
          renderAll();
        }
      });
    });

    $('albumManageSheet').hidden = false;
  }

  function openCoverPicker(folder) {
    const candidates = activeItems().filter((x) => x.folder === folder && x.type === 'image');
    const list = candidates.length ? candidates : activeItems().filter((x) => x.type === 'image');
    $('coverPickerTitle').textContent = `Sampul · ${albumTitle(folder)}`;
    const box = $('coverPickerGrid');
    if (!list.length) {
      box.innerHTML = `<div class="ios-empty"><p>Tidak ada foto untuk dijadikan sampul.</p></div>`;
    } else {
      box.innerHTML = `<div class="${gridClass()}">${list.map((it) => renderTileHTML(it)).join('')}</div>`;
      bindMediaGrid(box, list, {
        onPick: (picked) => {
          if (!state.prefs.albums[folder]) state.prefs.albums[folder] = {};
          state.prefs.albums[folder].coverId = picked.id;
          window.GFStorage.savePrefs(state.prefs);
          $('coverPickerSheet').hidden = true;
          renderAll();
          toast('Sampul album diperbarui.');
        }
      });
    }
    $('coverPickerSheet').hidden = false;
  }

  function createNewAlbumPrompt(selectInStudio = false) {
    const raw = prompt('Nama Album Baru:', '');
    if (!raw || !raw.trim()) return null;
    const clean = raw.trim().replace(/[<>:"/\\|?*]+/g, '');
    if (!clean) return null;
    if (!state.prefs.virtualAlbums.includes(clean)) {
      state.prefs.virtualAlbums.push(clean);
      window.GFStorage.savePrefs(state.prefs);
    }
    renderAll();
    if (selectInStudio) populateStudioAlbumSelect(clean);
    toast(`Album "${clean}" dibuat.`);
    return clean;
  }

  /* ========================================================================
     TAB 3: KREATIF (Step 1: Folders First -> Step 2: Normal View + Long-Press Select)
     ======================================================================== */
  function getCreativeFolderPhotos() {
    const allPhotos = activeItems().filter((x) => x.type === 'image' && !isHiddenFolder(x.folder));
    if (!state.creativeOpenFolder) return [];
    if (state.creativeOpenFolder === '__all__') return allPhotos;
    return allPhotos.filter((x) => x.folder === state.creativeOpenFolder);
  }

  function renderCreativeTab() {
    const foldersView = $('creativeFoldersView');
    const photosView = $('creativePhotosView');

    /* Step 1: Root of Kreatif shows Folder Cards first! */
    if (!state.creativeOpenFolder) {
      foldersView.hidden = false;
      photosView.hidden = true;
      const livePhotos = activeItems().filter((x) => x.type === 'image' && !isHiddenFolder(x.folder));
      const folders = allKnownFolders(false);

      /* "Semua Foto" card + each individual Folder card */
      const allCoverItem = livePhotos[0];
      const allCoverSrc = allCoverItem ? (allCoverItem.thumbUrl || (allCoverItem.source !== 'android' ? allCoverItem.url : EMPTY_PIXEL)) : '';
      const allCover = allCoverItem
        ? `<img src="${esc(allCoverSrc)}" data-thumb-id="${esc(allCoverItem.id)}" alt="Semua Foto" loading="lazy" />`
        : `<div class="album-empty-cover">${window.GFIcons.icon('photos', 32)}</div>`;

      const allCardHTML = `
        <div class="album-card" data-album="__all__">
          <div class="album-cover-wrap">${allCover}</div>
          <div class="album-meta">
            <strong>Semua Foto</strong>
            <span>${livePhotos.length}</span>
          </div>
        </div>
      `;

      const folderCardsHTML = folders.map((f) => renderAlbumCardHTML(f, livePhotos, false)).join('');
      $('creativeAlbumsGrid').innerHTML = allCardHTML + folderCardsHTML;

      bindAlbumCards($('creativeAlbumsGrid'), (pickedFolder) => {
        state.creativeOpenFolder = pickedFolder;
        state.selectMode = false;
        state.selectedIds.clear();
        window.scrollTo({ top: 0 });
        syncHeaderAndNav();
        renderCreativeTab();
      });
      return;
    }

    /* Step 2: Inside a chosen folder — photos are NOT auto-selected!
       Short tap = normal Fullscreen Viewer (with single-photo Edit EXIF button).
       Long-press (or tapping "Pilih" in header) = activates Multi-Select Mode! */
    foldersView.hidden = true;
    photosView.hidden = false;
    const items = getCreativeFolderPhotos();
    const wrap = $('creativeGridContainer');

    if (!items.length) {
      wrap.innerHTML = `
        <div class="ios-empty">
          <div class="ios-empty-icon">${window.GFIcons.icon('photos', 38)}</div>
          <h3>Folder Ini Belum Berisi Foto</h3>
          <p>Pilih folder lain yang memiliki foto JPG atau PNG.</p>
        </div>
      `;
      return;
    }

    wrap.innerHTML = `<div class="${gridClass()}">${items.map((it) => renderTileHTML(it, { showCheck: state.selectMode })).join('')}</div>`;
    bindMediaGrid(wrap, items, { allowLongPressSelect: true });
  }

  /* ========================================================================
     PENGATURAN SHEET (Main Page + Sub-Menu "Pilih Folder Foto" with iOS Checkmarks)
     ======================================================================== */
  function openSettingsSheet() {
    $('headerPopover').hidden = true;
    $('settingsMainPage').hidden = false;
    $('settingsFoldersPage').hidden = true;
    applyThemeState();
    $('switchDenseGrid').checked = Boolean(state.prefs.gridDense);
    $('settingsFolderCountBadge').textContent = `${getEnabledPhotoSources().length} Folder`;

    if (window.GFStorage.isNativeAndroid()) {
      $('connectFolderTitle').textContent = state.needsPermission ? 'Izinkan Akses Foto & Video' : 'Segarkan Pustaka Media';
      $('connectFolderDesc').textContent = 'Pindai seluruh folder foto & video di penyimpanan HP';
    } else {
      $('connectFolderTitle').textContent = 'Pilih Folder Perangkat';
      $('connectFolderDesc').textContent = state.storageMode === 'fs-handle' ? 'Folder perangkat aktif terhubung' : 'Hubungkan folder foto/video dari perangkat ini';
    }

    $('settingsSheet').hidden = false;
  }

  function renderSettingsFolderSources() {
    const folders = allKnownFolders(false);
    const enabled = new Set(getEnabledPhotoSources());
    $('settingsFolderCountBadge').textContent = `${enabled.size} Folder`;
    const box = $('folderSourceList');

    if (!folders.length) {
      box.innerHTML = `<div class="ios-row-static"><span style="color:var(--text-secondary);">Belum ada folder tersedia</span></div>`;
      return;
    }

    /* Authentic iOS Checkmark List Rows (Zero square boxes!) */
    box.innerHTML = folders
      .map((f) => {
        const cnt = activeItems().filter((x) => x.folder === f).length;
        const checked = enabled.has(f);
        return `
          <button type="button" class="ios-row-btn" data-src-row="${esc(f)}">
            <div class="ios-row-copy">
              <strong>${esc(albumTitle(f))}</strong>
              <small>${cnt} media</small>
            </div>
            <span class="ios-check-mark">${checked ? window.GFIcons.icon('check', 18) : ''}</span>
          </button>
        `;
      })
      .join('');

    box.querySelectorAll('[data-src-row]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const folder = btn.dataset.srcRow;
        if (enabled.has(folder)) {
          if (enabled.size <= 1) {
            toast('Minimal 1 folder harus aktif untuk Tab Foto.');
            return;
          }
          enabled.delete(folder);
        } else {
          enabled.add(folder);
        }
        state.prefs.photoSources = [...enabled];
        window.GFStorage.savePrefs(state.prefs);
        renderSettingsFolderSources();
        renderAll();
      });
    });
  }

  /* ========================================================================
     SEARCH SHEET
     ======================================================================== */
  function renderSearchResults() {
    const q = state.searchQuery.trim().toLocaleLowerCase();
    const filters = state.searchFilters;
    const results = activeItems().filter((item) => {
      if (isHiddenFolder(item.folder)) return false;
      if (filters.has('fav') && !isFav(item)) return false;
      if (filters.has('video') && item.type !== 'video') return false;
      if (filters.has('gps') && !(item.meta && Number.isFinite(item.meta.lat) && Number.isFinite(item.meta.lon))) return false;
      if (filters.has('hdr') && !item.meta?.isUltraHdr) return false;
      if (!q) return true;

      const dtText = new Date(item.dateModified).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
      const hay = [
        item.name,
        item.folder,
        albumTitle(item.folder),
        dtText,
        item.meta?.make || '',
        item.meta?.model || '',
        item.meta?.cameraDisplay || '',
        item.meta?.lens || '',
        item.meta?.description || ''
      ].join(' ').toLocaleLowerCase();
      return hay.includes(q);
    });

    const box = $('searchResultsContainer');
    if (!results.length) {
      box.innerHTML = `<div class="ios-empty"><p>Tidak ada hasil yang cocok.</p></div>`;
      return;
    }
    box.innerHTML = `<div class="${gridClass()}" style="padding:0;">${results.map((it) => renderTileHTML(it)).join('')}</div>`;
    bindMediaGrid(box, results);
  }

  /* ========================================================================
     APPLE iOS 26 FULLSCREEN VIEWER + FILMSTRIP + VIDEO BAR + SLIDE-UP EXIF
     ======================================================================== */
  function openViewer(list, index) {
    if (!list || !list.length) return;
    state.viewerList = list;
    state.viewerIndex = Math.max(0, Math.min(list.length - 1, index));
    $('viewerPopover').hidden = true;
    $('viewerExifSheet').hidden = true;
    $('viewerModal').hidden = false;
    document.body.style.overflow = 'hidden';
    renderViewerItem();
  }

  function closeViewer() {
    const vid = $('viewerVideo');
    if (vid) {
      vid.pause();
      vid.removeAttribute('src');
    }
    $('viewerPopover').hidden = true;
    $('viewerExifSheet').hidden = true;
    $('viewerModal').hidden = true;
    document.body.style.overflow = '';
  }

  function renderViewerFilmstrip() {
    const strip = $('viewerFilmstrip');
    if (!strip) return;
    const list = state.viewerList;
    if (list.length <= 1) {
      strip.innerHTML = '';
      return;
    }
    /* Window of up to 15 neighbors around active index so strip stays lightweight */
    const start = Math.max(0, state.viewerIndex - 7);
    const end = Math.min(list.length, start + 15);
    const html = [];
    for (let i = start; i < end; i++) {
      const it = list[i];
      const src = it.thumbUrl || (it.source !== 'android' && it.type === 'image' ? it.url : EMPTY_PIXEL);
      html.push(
        `<div class="ios-film-item ${i === state.viewerIndex ? 'active' : ''}" data-film-idx="${i}">
           <img src="${esc(src)}" data-thumb-id="${esc(it.id)}" alt="" />
         </div>`
      );
    }
    strip.innerHTML = html.join('');
    strip.querySelectorAll('[data-film-idx]').forEach((el) => {
      el.addEventListener('click', () => {
        state.viewerIndex = Number(el.dataset.filmIdx);
        renderViewerItem();
      });
    });
    observeLazyThumbs(strip);
  }

  async function renderViewerItem() {
    const item = state.viewerList[state.viewerIndex];
    if (!item) {
      closeViewer();
      return;
    }
    state.viewerZoom = 1;
    $('viewerPopover').hidden = true;

    const d = new Date(item.dateModified);
    $('viewerTitleDate').textContent = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    $('viewerSubTime').textContent = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

    const fav = isFav(item);
    const favBtn = $('btnViewerFav');
    favBtn.classList.toggle('is-fav', fav);
    favBtn.innerHTML = window.GFIcons.icon(fav ? 'heartFill' : 'heart', 21);

    const trashed = isTrashed(item);
    $('btnViewerDelete').innerHTML = window.GFIcons.icon(trashed ? 'restore' : 'trash', 20);

    const isImg = item.type === 'image';
    $('btnViewerEditExif').hidden = !isImg;
    $('vMenuEditExif').hidden = !isImg;
    $('vMenuEditSep').hidden = !isImg;
    $('vMenuExternalVideo').hidden = isImg;
    $('vMenuExtSep').hidden = isImg;

    $('btnViewerPrev').hidden = state.viewerIndex <= 0;
    $('btnViewerNext').hidden = state.viewerIndex >= state.viewerList.length - 1;
    $('viewerBadgeRow').hidden = !item.meta?.isUltraHdr;

    const img = $('viewerImg');
    const vid = $('viewerVideo');
    const vCtrl = $('videoControls');
    img.style.transform = 'scale(1)';
    vid.style.transform = 'scale(1)';

    if (item.type === 'video') {
      img.hidden = true;
      vid.hidden = false;
      vCtrl.hidden = false;
      vid.src = item.url;
      vid.playbackRate = state.vidSpeeds[state.vidSpeedIdx] || 1;
      $('btnVidSpeed').textContent = `${vid.playbackRate}x`;
      $('btnVidPlay').innerHTML = window.GFIcons.icon('playFill', 18);
      vid.play().catch(() => {});
    } else {
      vid.pause();
      vid.hidden = true;
      vCtrl.hidden = true;
      img.hidden = false;
      img.src = item.url;
    }

    renderViewerFilmstrip();

    /* On Android, avoid heavy EXIF decode until Info (i) is opened; on Web, read right away */
    if (!window.GFStorage.isNativeAndroid() || !$('viewerExifSheet').hidden) {
      await populateExifReaderData(item);
      $('viewerBadgeRow').hidden = !item.meta?.isUltraHdr;
    }
  }

  async function populateExifReaderData(item) {
    $('readerFileNameSub').textContent = `${item.name} · ${humanSize(item.size)}`;
    $('readerCameraTitle').textContent = item.type === 'video' ? 'Detail Video' : 'Membaca EXIF…';
    $('readerLensSub').textContent = '—';
    $('readerBadges').innerHTML = '';
    $('readerCaptionBox').hidden = true;

    let meta = item.meta || {};
    if (item.type === 'image' && (!meta.cameraDisplay && !meta._inspected)) {
      try {
        const blob = await window.GFStorage.getMediaBlob(item);
        meta = await window.FrameExifEngine.readMetadata(blob, item.name);
        meta._inspected = true;
        item.meta = meta;
        if (meta.width) item.width = meta.width;
        if (meta.height) item.height = meta.height;
      } catch (_) {}
    }

    const current = state.viewerList[state.viewerIndex];
    if (!current || current.id !== item.id) return;

    const ext = window.FrameExifEngine.extOf(item.name).toUpperCase();
    const badges = [`<span class="ios-badge">${esc(ext)}</span>`];
    if (meta.isUltraHdr) badges.push(`<span class="ios-badge hdr">ULTRA HDR</span>`);
    $('readerBadges').innerHTML = badges.join('');

    if (item.type === 'video') {
      $('readerCameraTitle').textContent = 'Klip Video';
      $('readerLensSub').textContent = albumTitle(item.folder);
    } else {
      $('readerCameraTitle').textContent = meta.cameraDisplay || 'Tanpa Info Kamera';
      $('readerLensSub').textContent = meta.lens || (meta.cameraDisplay ? 'Lensa bawaan' : 'Metadata kamera kosong');
    }

    const resText = (meta.width || item.width) && (meta.height || item.height)
      ? `${meta.width || item.width}×${meta.height || item.height}`
      : '—';

    const cells = item.type === 'video'
      ? [
          ['Format', ext],
          ['Ukuran', humanSize(item.size)],
          ['Durasi', item.duration ? fmtDuration(item.duration) : '—']
        ]
      : [
          ['ISO', meta.iso || '—'],
          ['Shutter', meta.shutter || '—'],
          ['Aperture', meta.aperture || '—'],
          ['Focal', meta.focal || '—'],
          ['Resolusi', resText],
          ['Megapiksel', meta.megapixels || '—']
        ];

    $('readerBentoGrid').innerHTML = cells
      .map(([lbl, val]) => `<div class="ios-exif-cell"><small>${esc(lbl)}</small><strong>${esc(val)}</strong></div>`)
      .join('');

    if (meta.description) {
      $('readerCaptionBox').hidden = false;
      $('readerCaptionBox').textContent = meta.description;
    }

    const hasGps = Number.isFinite(meta.lat) && Number.isFinite(meta.lon);
    $('readerMapCard').hidden = !hasGps;
    $('readerNoMapBox').hidden = hasGps || item.type === 'video';

    if (hasGps) {
      const coordStr = `${Number(meta.lat).toFixed(5)}, ${Number(meta.lon).toFixed(5)}`;
      $('readerCoordsText').textContent = coordStr;
      $('btnCopyCoords').onclick = () => {
        navigator.clipboard?.writeText(coordStr);
        toast('Koordinat disalin.');
      };
      if (!$('viewerExifSheet').hidden) {
        renderReadOnlyMiniMap(meta.lat, meta.lon);
      }
    }
  }

  async function openViewerExifSheet() {
    $('viewerPopover').hidden = true;
    $('viewerExifSheet').hidden = false;
    const item = state.viewerList[state.viewerIndex];
    if (item) {
      await populateExifReaderData(item);
      $('viewerBadgeRow').hidden = !item.meta?.isUltraHdr;
      if (item.meta && Number.isFinite(item.meta.lat) && Number.isFinite(item.meta.lon)) {
        renderReadOnlyMiniMap(item.meta.lat, item.meta.lon);
      }
    }
  }

  function renderReadOnlyMiniMap(lat, lon) {
    if (!window.maplibregl) return;
    const pos = [Number(lon), Number(lat)];
    setTimeout(() => {
      try {
        if (!state.miniMap) {
          state.miniMap = new window.maplibregl.Map({
            container: 'viewerMiniMap',
            style: 'https://tiles.openfreemap.org/styles/liberty',
            center: pos,
            zoom: 13,
            interactive: false,
            attributionControl: false
          });
          state.miniMapMarker = new window.maplibregl.Marker({ color: '#007aff' }).setLngLat(pos).addTo(state.miniMap);
        } else {
          state.miniMap.resize();
          state.miniMap.jumpTo({ center: pos, zoom: 13 });
          state.miniMapMarker.setLngLat(pos);
        }
      } catch (_) {}
    }, 60);
  }

  function setupVideoPlayerControls() {
    const vid = $('viewerVideo');
    const scrub = $('vidScrubber');
    const syncPlay = () => {
      $('btnVidPlay').innerHTML = window.GFIcons.icon(vid.paused ? 'playFill' : 'pauseFill', 18);
    };
    vid.addEventListener('play', syncPlay);
    vid.addEventListener('pause', syncPlay);
    vid.addEventListener('loadedmetadata', () => {
      const cur = state.viewerList[state.viewerIndex];
      if (cur && !cur.duration && Number.isFinite(vid.duration)) cur.duration = vid.duration;
    });
    vid.addEventListener('timeupdate', () => {
      if (vid.duration > 0) scrub.value = String((vid.currentTime / vid.duration) * 100);
    });
    vid.addEventListener('error', () => {
      toast('Format video membutuhkan pemutar eksternal (menu titik tiga kanan atas).');
    });
    scrub.addEventListener('input', () => {
      if (vid.duration > 0) vid.currentTime = (Number(scrub.value) / 100) * vid.duration;
    });
    $('btnVidPlay').onclick = () => (vid.paused ? vid.play() : vid.pause());
    $('btnVidMute').onclick = () => {
      vid.muted = !vid.muted;
      $('btnVidMute').innerHTML = window.GFIcons.icon(vid.muted ? 'volumeOff' : 'volumeOn', 18);
    };
    $('btnVidSpeed').onclick = () => {
      state.vidSpeedIdx = (state.vidSpeedIdx + 1) % state.vidSpeeds.length;
      vid.playbackRate = state.vidSpeeds[state.vidSpeedIdx];
      $('btnVidSpeed').textContent = `${vid.playbackRate}x`;
    };
  }

  function setupViewerGestures() {
    const stage = $('viewerStage');
    let sx = 0, sy = 0, active = false;
    stage.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || state.viewerZoom !== 1) { active = false; return; }
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      active = true;
    }, { passive: true });

    stage.addEventListener('touchend', (e) => {
      if (!active || !e.changedTouches.length) return;
      active = false;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        if (dx < 0 && state.viewerIndex < state.viewerList.length - 1) { state.viewerIndex++; renderViewerItem(); }
        else if (dx > 0 && state.viewerIndex > 0) { state.viewerIndex--; renderViewerItem(); }
      } else if (dy < -50 && Math.abs(dy) > Math.abs(dx)) {
        openViewerExifSheet();
      } else if (dy > 75 && Math.abs(dy) > Math.abs(dx)) {
        closeViewer();
      }
    }, { passive: true });

    /* Also support mouse wheel up / double click zoom on desktop preview */
    $('viewerImg').addEventListener('dblclick', () => {
      state.viewerZoom = state.viewerZoom === 1 ? 2.2 : 1;
      $('viewerImg').style.transform = `scale(${state.viewerZoom})`;
    });
  }

  /* ========================================================================
     CREATIVE EXIF STUDIO SHEET
     ======================================================================== */
  function populateStudioAlbumSelect(preferred = 'Frame Studio') {
    const folders = allKnownFolders(false);
    if (!folders.includes('Frame Studio')) folders.unshift('Frame Studio');
    const sel = $('studioDestAlbum');
    sel.innerHTML = folders.map((f) => `<option value="${esc(f)}">${esc(albumTitle(f))}</option>`).join('');
    sel.value = folders.includes(preferred) ? preferred : 'Frame Studio';
  }

  function syncStudioModulesUI() {
    document.querySelectorAll('[data-smod]').forEach((chip) => {
      chip.classList.toggle('active', state.studioMods.has(chip.dataset.smod));
    });
    for (const m of ['camera', 'location', 'time', 'hdr', 'rename', 'convert']) {
      const card = $(`studioCard-${m}`);
      if (card) card.hidden = !state.studioMods.has(m);
    }
    if (state.studioMods.has('location')) setTimeout(initStudioMap, 60);
    syncRenamePreview();
  }

  function syncRenamePreview() {
    const prefix = $('stPrefix').value.trim() || 'IMG_';
    const start = Number($('stStartNum').value) || 0;
    const pad = Number($('stPadding').value) || 4;
    $('stRenamePreview').textContent = `Contoh: ${prefix}${String(start).padStart(pad, '0')}.jpg`;
  }

  function openExifStudio(targetIds = null, focusMod = null) {
    const ids = Array.isArray(targetIds) && targetIds.length ? targetIds : [...state.selectedIds];
    const batch = activeItems().filter((x) => ids.includes(x.id) && x.type === 'image');
    if (!batch.length) {
      toast('Pilih foto JPG/PNG terlebih dahulu.');
      return;
    }
    state.studioBatchIds = batch.map((x) => x.id);
    if (focusMod) state.studioMods.add(focusMod);

    $('studioBatchSub').textContent = batch.length === 1 ? `1 foto (${batch[0].name})` : `${batch.length} foto dipilih`;
    populateStudioAlbumSelect('Frame Studio');

    if (!state.studioTemplate && !$('stMake').value) {
      const tpls = window.FrameExifEngine.getTemplates();
      const def = tpls.find((t) => /iphone 17 pro/i.test(t.name)) || tpls[0];
      if (def) applyStudioTemplate(def);
    } else if (state.studioTemplate && $('studioPresetSelect').value === 'random') {
      applyStudioTemplate(state.studioTemplate);
    }

    syncStudioModulesUI();
    $('exifStudioSheet').hidden = false;
  }

  function applyStudioTemplate(tpl) {
    state.studioTemplate = tpl;
    $('studioTplName').textContent = tpl.name;
    $('studioTplSub').textContent = `${tpl.make} · ${tpl.model}${tpl.lens ? ` · ${tpl.lens}` : ''}`;
    const vals = window.FrameExifEngine.generatePresetValues(tpl, $('studioPresetSelect').value === 'random');
    if (!vals) return;
    $('stMake').value = vals.make;
    $('stModel').value = vals.model;
    $('stLens').value = vals.lens;
    $('stAperture').value = vals.aperture;
    $('stShutter').value = vals.shutter;
    $('stIso').value = vals.iso;
    $('stFocal').value = vals.focal;
    $('stFlash').value = vals.flash;
  }

  function renderDeviceCatalog() {
    const q = $('catalogSearchInput').value.trim().toLocaleLowerCase();
    const tpls = window.FrameExifEngine.getTemplates().filter((item) => {
      if (state.catalogFilter !== 'all') {
        const isPhone = /ponsel|phone/i.test(item.type || '');
        if (state.catalogFilter === 'Ponsel' && !isPhone) return false;
        if (state.catalogFilter === 'Kamera' && isPhone) return false;
      }
      if (!q) return true;
      return `${item.name} ${item.brand} ${item.make} ${item.model} ${item.lens}`.toLocaleLowerCase().includes(q);
    });

    const byBrand = new Map();
    for (const t of tpls) {
      const brand = t.brand || t.make || 'Lainnya';
      if (!byBrand.has(brand)) byBrand.set(brand, new Map());
      const devs = byBrand.get(brand);
      const dKey = t.deviceId || `${brand}-${t.deviceName}`;
      if (!devs.has(dKey)) devs.set(dKey, { key: dKey, name: t.deviceName || t.model, lenses: [] });
      devs.get(dKey).lenses.push(t);
    }

    const box = $('catalogListContainer');
    if (!byBrand.size) {
      box.innerHTML = `<div class="ios-empty"><p>Perangkat tidak ditemukan.</p></div>`;
      return;
    }

    box.innerHTML = [...byBrand.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([brand, devs]) => `
        <div class="ios-group-label">${esc(brand)}</div>
        <div class="ios-group-card">
          ${[...devs.values()]
            .map((dev) => {
              const open = Boolean(q) || state.expandedDevices.has(dev.key);
              return `
                <div>
                  <button type="button" class="ios-row-btn" data-dev-toggle="${esc(dev.key)}">
                    <strong>${esc(dev.name)}</strong>
                    <span style="display:inline-flex; align-items:center; gap:5px; font-size:13px; color:var(--text-secondary);">
                      ${dev.lenses.length}
                      ${window.GFIcons.icon(open ? 'chevronDown' : 'chevronRight', 15)}
                    </span>
                  </button>
                  ${
                    open
                      ? dev.lenses
                          .map(
                            (l) => `
                            <button type="button" class="ios-row-btn" style="padding-left:28px;" data-pick-tpl="${esc(l.id)}">
                              <div class="ios-row-copy">
                                <strong>${esc(l.cameraName)}</strong>
                                <small>${esc([l.aperture && `ƒ/${l.aperture}`, l.focal35 && `${l.focal35}mm`, l.lens].filter(Boolean).join(' · ') || l.model)}</small>
                              </div>
                              ${state.studioTemplate?.id === l.id ? `<span style="color:var(--accent);">${window.GFIcons.icon('check', 17)}</span>` : ''}
                            </button>
                          `
                          )
                          .join('')
                      : ''
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      `
      )
      .join('');

    box.querySelectorAll('[data-dev-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.devToggle;
        if (state.expandedDevices.has(k)) state.expandedDevices.delete(k);
        else state.expandedDevices.add(k);
        renderDeviceCatalog();
      });
    });

    box.querySelectorAll('[data-pick-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = window.FrameExifEngine.getTemplates().find((x) => x.id === btn.dataset.pickTpl);
        if (picked) {
          applyStudioTemplate(picked);
          $('deviceCatalogSheet').hidden = true;
        }
      });
    });
  }

  function initStudioMap() {
    if (!window.maplibregl) return;
    if (state.studioMap) {
      state.studioMap.resize();
      return;
    }
    try {
      state.studioMap = new window.maplibregl.Map({
        container: 'studioMap',
        style: 'https://tiles.openfreemap.org/styles/liberty',
        center: [106.8272, -6.1754],
        zoom: 4.5
      });
      state.studioMap.on('click', (e) => setStudioCoords(e.lngLat.lat, e.lngLat.lng, false));
    } catch (_) {}
  }

  function setStudioCoords(lat, lon, fly = true) {
    state.studioRemoveGps = false;
    const la = Number(lat), lo = Number(lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return;
    $('stLat').value = la.toFixed(6);
    $('stLon').value = lo.toFixed(6);
    $('stLocStatus').textContent = `Pin GPS: ${la.toFixed(5)}, ${lo.toFixed(5)}`;
    if (state.studioMap) {
      if (!state.studioMarker) state.studioMarker = new window.maplibregl.Marker({ color: '#007aff' }).setLngLat([lo, la]).addTo(state.studioMap);
      else state.studioMarker.setLngLat([lo, la]);
      if (fly) state.studioMap.easeTo({ center: [lo, la], zoom: 13 });
    }
  }

  async function searchStudioPlace() {
    const q = $('stPlaceSearch').value.trim();
    if (!q) return;
    $('stLocStatus').textContent = 'Mencari lokasi…';
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`, {
        headers: { 'Accept-Language': 'id,en' }
      });
      const items = await r.json();
      if (!items.length) {
        $('stLocStatus').textContent = 'Tempat tidak ditemukan.';
        return;
      }
      setStudioCoords(items[0].lat, items[0].lon, true);
      $('stPlaceSearch').value = items[0].display_name;
    } catch (_) {
      $('stLocStatus').textContent = 'Pencarian membutuhkan koneksi internet.';
    }
  }

  async function runStudioBatchSave() {
    const batch = activeItems().filter((x) => state.studioBatchIds.includes(x.id) && x.type === 'image');
    if (!batch.length) return;
    if (!state.studioMods.size) {
      toast('Pilih minimal 1 bagian yang diubah.');
      return;
    }

    const destAlbum = $('studioDestAlbum').value || 'Frame Studio';
    const camOn = state.studioMods.has('camera');
    const locOn = state.studioMods.has('location');
    const timOn = state.studioMods.has('time');
    const hdrOn = state.studioMods.has('hdr');
    const renOn = state.studioMods.has('rename');
    const aiOn = state.studioMods.has('ai');
    const convOn = state.studioMods.has('convert');

    const fields = {
      make: camOn ? $('stMake').value.trim() : '',
      model: camOn ? $('stModel').value.trim() : '',
      lens: camOn ? $('stLens').value.trim() : '',
      aperture: camOn ? $('stAperture').value.trim() : '',
      shutter: camOn ? $('stShutter').value.trim() : '',
      iso: camOn ? $('stIso').value.trim() : '',
      focal: camOn ? $('stFocal').value.trim() : '',
      flash: camOn ? $('stFlash').value : '',
      date: timOn ? $('stDate').value : '',
      time: timOn ? $('stTime').value : '',
      description: timOn ? $('stCaption').value.trim() : '',
      lat: locOn ? $('stLat').value.trim() : '',
      lon: locOn ? $('stLon').value.trim() : '',
      removeGps: locOn && state.studioRemoveGps,
      stripAi: aiOn,
      convertPng: convOn,
      jpegQuality: (Number($('stJpegQuality').value) || 88) / 100,
      hdrMode: hdrOn ? $('stHdrMode').value : 'keep',
      hdrMax: Number($('stHdrStrength').value) || 1,
      clean: camOn || timOn,
      meta: camOn || timOn || locOn || aiOn,
      extras: camOn && state.studioTemplate ? {
        focal35: Number(state.studioTemplate.focal35) || 0,
        metering: state.studioTemplate.metering || '',
        program: state.studioTemplate.program || '',
        wb: state.studioTemplate.wb || ''
      } : null
    };

    const prefix = $('stPrefix').value.trim() || 'IMG_';
    const startNum = Number($('stStartNum').value) || 1000;
    const pad = Number($('stPadding').value) || 4;

    $('exifStudioSheet').hidden = true;
    $('progressSheet').hidden = false;

    let savedCount = 0;
    for (let i = 0; i < batch.length; i++) {
      const item = batch[i];
      $('progTitle').textContent = 'Menyimpan EXIF…';
      $('progDetail').textContent = item.name;
      $('progCount').textContent = `${i + 1} / ${batch.length}`;
      $('progFill').style.width = `${Math.round((i / batch.length) * 100)}%`;
      await new Promise((r) => setTimeout(r, 15));

      try {
        const srcBlob = await window.GFStorage.getMediaBlob(item);
        const processed = await window.FrameExifEngine.processAndWriteExif(srcBlob, item.name, fields);
        const outExt = processed.ext || 'jpg';
        const baseOrig = item.name.replace(/\.[^.]+$/, '');
        const outName = renOn
          ? `${prefix}${String(startNum + i).padStart(pad, '0')}.${outExt}`
          : `${baseOrig}_frame.${outExt}`;

        await window.GFStorage.savePhotoToAlbum({
          blob: processed.blob,
          fileName: outName,
          albumFolder: destAlbum,
          dateModified: Date.now() + i
        });
        savedCount++;
      } catch (err) {
        if (batch.length === 1) {
          $('progressSheet').hidden = true;
          toast(`Gagal: ${err.message || err}`);
          return;
        }
      }
      $('progFill').style.width = `${Math.round(((i + 1) / batch.length) * 100)}%`;
    }

    if (!state.prefs.virtualAlbums.includes(destAlbum)) {
      state.prefs.virtualAlbums.push(destAlbum);
      window.GFStorage.savePrefs(state.prefs);
    }

    $('progressSheet').hidden = true;
    state.selectMode = false;
    state.selectedIds.clear();
    await reloadLibrary();
    toast(`${savedCount} foto disimpan ke "${albumTitle(destAlbum)}".`);
  }

  /* ========================================================================
     BACKGROUND METADATA INDEXER (Web/PC Only — NEVER runs full-res read on Android!)
     ======================================================================== */
  async function runBackgroundMetadataIndexer() {
    if (window.GFStorage.isNativeAndroid() || state.indexBusy) return;
    state.indexBusy = true;
    try {
      let changed = false;
      for (const item of state.allItems) {
        if (item.type !== 'image') continue;
        if (item.meta && (item.meta._inspected || item.meta.cameraDisplay || item.meta.isUltraHdr !== undefined)) continue;
        try {
          const blob = await window.GFStorage.getMediaBlob(item);
          const meta = await window.FrameExifEngine.readMetadata(blob, item.name);
          meta._inspected = true;
          item.meta = meta;
          if (meta.width && !item.width) item.width = meta.width;
          if (meta.height && !item.height) item.height = meta.height;
          changed = true;
        } catch (_) {
          item.meta = { ...(item.meta || {}), _inspected: true };
        }
        await new Promise((r) => setTimeout(r, 15));
      }
      if (changed) renderAll();
    } finally {
      state.indexBusy = false;
    }
  }

  /* ========================================================================
     NAVIGATION & GLOBAL WIRING
     ======================================================================== */
  function switchTab(tab) {
    state.tab = tab;
    state.selectMode = false;
    state.selectedIds.clear();
    $('headerPopover').hidden = true;
    $('view-photos').hidden = tab !== 'photos';
    $('view-collections').hidden = tab !== 'collections';
    $('view-creative').hidden = tab !== 'creative';
    window.scrollTo({ top: 0 });
    renderAll();
  }

  function renderAll() {
    syncHeaderAndNav();
    if (state.tab === 'photos') renderPhotosTab();
    else if (state.tab === 'collections') renderCollectionsTab();
    else if (state.tab === 'creative') renderCreativeTab();
  }

  async function reloadLibrary() {
    const res = await window.GFStorage.scanAllMedia();
    state.allItems = res.items || [];
    state.itemsById = new Map(state.allItems.map((x) => [x.id, x]));
    state.needsPermission = Boolean(res.needsPermission);
    state.storageMode = res.mode || 'web';
    state.photosLimit = 90;
    renderAll();
    runBackgroundMetadataIndexer();
  }

  async function triggerConnectFolder() {
    const res = await window.GFStorage.mountLocalFolder();
    if (res === 'fallback-input') {
      $('dirPickerInput').value = '';
      $('dirPickerInput').click();
      return;
    }
    if (res) {
      state.allItems = res.items || [];
      state.itemsById = new Map(state.allItems.map((x) => [x.id, x]));
      state.needsPermission = Boolean(res.needsPermission);
      state.storageMode = res.mode || 'fs-handle';
      state.prefs.photoSources = null;
      state.photosLimit = 90;
      renderSettingsFolderSources();
      renderAll();
      runBackgroundMetadataIndexer();
      toast(`Folder terhubung (${state.allItems.length} media).`);
    }
  }

  async function init() {
    window.GFIcons.hydrateIcons();
    applyThemeState();
    setupVideoPlayerControls();
    setupViewerGestures();

    /* Header Back Button (Works for both Koleksi Detail and Kreatif Folder Detail) */
    $('btnHeaderBack').onclick = () => {
      if (state.tab === 'collections' && state.openCollection) {
        state.openCollection = null;
        renderAll();
      } else if (state.tab === 'creative' && state.creativeOpenFolder) {
        state.creativeOpenFolder = null;
        state.selectMode = false;
        state.selectedIds.clear();
        renderAll();
      }
    };

    /* Header Select Toggle inside Kreatif Folder */
    $('btnHeaderSelectToggle').onclick = () => {
      state.selectMode = !state.selectMode;
      if (!state.selectMode) state.selectedIds.clear();
      renderAll();
    };

    /* Header Three-Dots Popover Menu & Avatar */
    $('btnHeaderMore').onclick = (e) => {
      e.stopPropagation();
      const pop = $('headerPopover');
      pop.hidden = !pop.hidden;
    };
    document.addEventListener('pointerdown', (e) => {
      const pop = $('headerPopover');
      if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('#btnHeaderMore')) {
        pop.hidden = true;
      }
    });
    $('btnHeaderAvatar').onclick = () => {
      toast('Akun Pengguna — disiapkan untuk versi mendatang.');
    };

    $('menuOpenSearch').onclick = () => {
      $('headerPopover').hidden = true;
      $('searchSheet').hidden = false;
      renderSearchResults();
      setTimeout(() => $('searchInput').focus(), 60);
    };
    $('menuNewAlbum').onclick = () => {
      $('headerPopover').hidden = true;
      createNewAlbumPrompt(false);
    };
    $('menuOpenSettings').onclick = openSettingsSheet;

    /* Bottom Floating Tab Pill */
    document.querySelectorAll('.ios-tab-item[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nav = btn.dataset.nav;
        if (nav === state.tab) {
          if (nav === 'collections') state.openCollection = null;
          if (nav === 'creative') state.creativeOpenFolder = null;
        }
        switchTab(nav);
      });
    });

    /* Bottom Multi-Select Pill (Active when Long-Pressing or Choosing in Kreatif) */
    $('btnSelectCancel').onclick = () => {
      state.selectMode = false;
      state.selectedIds.clear();
      renderAll();
    };
    $('btnSelectAll').onclick = () => {
      const photos = getCreativeFolderPhotos();
      const allSelected = photos.length > 0 && photos.every((p) => state.selectedIds.has(p.id));
      if (allSelected) state.selectedIds.clear();
      else photos.forEach((p) => state.selectedIds.add(p.id));
      renderAll();
    };
    $('btnOpenExifStudio').onclick = () => openExifStudio();

    /* Settings Sheet & Sub-Menu Controls */
    $('btnCloseSettings').onclick = () => { $('settingsSheet').hidden = true; };
    $('btnCloseSettingsSub').onclick = () => { $('settingsSheet').hidden = true; };
    $('btnOpenFolderSubmenu').onclick = () => {
      renderSettingsFolderSources();
      $('settingsMainPage').hidden = true;
      $('settingsFoldersPage').hidden = false;
    };
    $('btnSettingsBack').onclick = () => {
      $('settingsFoldersPage').hidden = true;
      $('settingsMainPage').hidden = false;
    };
    $('btnConnectFolder').onclick = triggerConnectFolder;
    $('btnImportFiles').onclick = () => {
      $('filePickerInput').value = '';
      $('filePickerInput').click();
    };
    $('btnLoadSamples').onclick = async () => {
      toast('Memuat media contoh…');
      await window.GFStorage.loadInteractiveSamples();
      await reloadLibrary();
      renderSettingsFolderSources();
      toast('Media contoh siap.');
    };
    $('btnSourceCameraOnly').onclick = () => {
      const folders = allKnownFolders(false);
      const cams = folders.filter((f) => /dcim|camera|kamera|frame studio/i.test(f));
      state.prefs.photoSources = cams.length ? cams : folders.slice(0, 1);
      window.GFStorage.savePrefs(state.prefs);
      renderSettingsFolderSources();
      renderAll();
    };
    $('btnSourceAll').onclick = () => {
      state.prefs.photoSources = allKnownFolders(false);
      window.GFStorage.savePrefs(state.prefs);
      renderSettingsFolderSources();
      renderAll();
    };
    $('switchDarkMode').addEventListener('change', (e) => setDarkMode(e.target.checked));
    $('switchDenseGrid').addEventListener('change', (e) => {
      state.prefs.gridDense = e.target.checked;
      window.GFStorage.savePrefs(state.prefs);
      renderAll();
    });

    /* Hidden file & directory pickers */
    $('filePickerInput').addEventListener('change', async (e) => {
      if (!e.target.files?.length) return;
      const folder = state.tab === 'creative' && state.creativeOpenFolder && state.creativeOpenFolder !== '__all__'
        ? state.creativeOpenFolder
        : 'Impor Lokal';
      const n = await window.GFStorage.importFileList(e.target.files, folder);
      await reloadLibrary();
      renderSettingsFolderSources();
      toast(`${n} media ditambahkan.`);
    });
    $('dirPickerInput').addEventListener('change', async (e) => {
      if (!e.target.files?.length) return;
      const n = await window.GFStorage.importFileList(e.target.files, 'Folder Perangkat');
      state.prefs.photoSources = null;
      await reloadLibrary();
      renderSettingsFolderSources();
      toast(`${n} media dimuat.`);
    });

    /* Collections Controls */
    $('btnToggleHiddenAlbums').onclick = () => {
      state.showHiddenAlbums = !state.showHiddenAlbums;
      renderCollectionsTab();
    };
    $('btnCloseAlbumManage').onclick = () => { $('albumManageSheet').hidden = true; };
    $('btnCloseCoverPicker').onclick = () => { $('coverPickerSheet').hidden = true; };

    /* Search Sheet Controls */
    $('btnCloseSearch').onclick = () => { $('searchSheet').hidden = true; };
    $('searchInput').addEventListener('input', () => {
      state.searchQuery = $('searchInput').value;
      renderSearchResults();
    });
    document.querySelectorAll('[data-sfilter]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const f = chip.dataset.sfilter;
        if (state.searchFilters.has(f)) state.searchFilters.delete(f);
        else state.searchFilters.add(f);
        chip.classList.toggle('active', state.searchFilters.has(f));
        renderSearchResults();
      });
    });

    /* Viewer Controls (Apple iOS 26 Three-Dots Popover + 3-Part Bottom Bar) */
    $('btnViewerClose').onclick = closeViewer;
    $('btnViewerPrev').onclick = () => { if (state.viewerIndex > 0) { state.viewerIndex--; renderViewerItem(); } };
    $('btnViewerNext').onclick = () => { if (state.viewerIndex < state.viewerList.length - 1) { state.viewerIndex++; renderViewerItem(); } };
    $('btnViewerInfo').onclick = openViewerExifSheet;
    $('btnCloseExifReader').onclick = () => { $('viewerExifSheet').hidden = true; };
    $('viewerExifSheet').addEventListener('click', (e) => {
      if (e.target === $('viewerExifSheet')) $('viewerExifSheet').hidden = true;
    });

    $('btnViewerMore').onclick = (e) => {
      e.stopPropagation();
      $('viewerPopover').hidden = !$('viewerPopover').hidden;
    };
    document.addEventListener('pointerdown', (e) => {
      const vp = $('viewerPopover');
      if (vp && !vp.hidden && !vp.contains(e.target) && !e.target.closest('#btnViewerMore')) {
        vp.hidden = true;
      }
    });

    const openSingleEditExif = () => {
      const item = state.viewerList[state.viewerIndex];
      if (!item || item.type !== 'image') return;
      closeViewer();
      openExifStudio([item.id]);
    };
    $('btnViewerEditExif').onclick = openSingleEditExif;
    $('vMenuEditExif').onclick = openSingleEditExif;

    $('vMenuSetCover').onclick = () => {
      $('viewerPopover').hidden = true;
      const item = state.viewerList[state.viewerIndex];
      if (!item) return;
      if (!state.prefs.albums[item.folder]) state.prefs.albums[item.folder] = {};
      state.prefs.albums[item.folder].coverId = item.id;
      window.GFStorage.savePrefs(state.prefs);
      renderAll();
      toast(`Sampul "${albumTitle(item.folder)}" diatur.`);
    };
    $('vMenuExternalVideo').onclick = async () => {
      $('viewerPopover').hidden = true;
      const item = state.viewerList[state.viewerIndex];
      if (!item) return;
      const opened = await window.GFStorage.openExternalVideo(item);
      toast(opened ? 'Membuka pemutar eksternal…' : 'Mengunduh video…');
    };

    $('btnReaderAddGps').onclick = () => {
      const item = state.viewerList[state.viewerIndex];
      if (!item || item.type !== 'image') return;
      closeViewer();
      openExifStudio([item.id], 'location');
    };
    $('btnViewerFav').onclick = () => {
      const item = state.viewerList[state.viewerIndex];
      if (!item) return;
      const idx = state.prefs.favorites.indexOf(item.id);
      if (idx >= 0) state.prefs.favorites.splice(idx, 1);
      else state.prefs.favorites.push(item.id);
      window.GFStorage.savePrefs(state.prefs);
      renderViewerItem();
      renderAll();
    };
    $('btnViewerDownload').onclick = async () => {
      const item = state.viewerList[state.viewerIndex];
      if (!item) return;
      try {
        const blob = await window.GFStorage.getMediaBlob(item);
        const file = new File([blob], item.name, { type: item.mimeType || blob.type });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: item.name });
          return;
        }
        const u = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = u;
        a.download = item.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(u), 30000);
      } catch (_) {}
    };
    $('btnViewerDelete').onclick = () => {
      const item = state.viewerList[state.viewerIndex];
      if (!item) return;
      if (isTrashed(item)) {
        delete state.prefs.trashed[item.id];
        toast('Dipulihkan ke galeri.');
      } else {
        state.prefs.trashed[item.id] = Date.now();
        toast('Dipindahkan ke Baru Dihapus.');
      }
      window.GFStorage.savePrefs(state.prefs);
      state.viewerList.splice(state.viewerIndex, 1);
      if (!state.viewerList.length) closeViewer();
      else {
        state.viewerIndex = Math.min(state.viewerIndex, state.viewerList.length - 1);
        renderViewerItem();
      }
      renderAll();
    };

    /* Studio Events */
    $('btnCloseStudio').onclick = () => { $('exifStudioSheet').hidden = true; };
    $('btnStudioSaveTop').onclick = runStudioBatchSave;
    $('btnStudioSaveBatch').onclick = runStudioBatchSave;
    document.querySelectorAll('[data-smod]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const m = chip.dataset.smod;
        if (state.studioMods.has(m)) state.studioMods.delete(m);
        else state.studioMods.add(m);
        syncStudioModulesUI();
      });
    });
    $('btnStudioReroll').onclick = () => {
      if (state.studioTemplate) applyStudioTemplate(state.studioTemplate);
      else toast('Pilih perangkat terlebih dahulu.');
    };
    $('studioPresetSelect').addEventListener('change', () => {
      if (state.studioTemplate) applyStudioTemplate(state.studioTemplate);
    });
    $('btnOpenDeviceCatalog').onclick = () => {
      $('catalogSearchInput').value = '';
      renderDeviceCatalog();
      $('deviceCatalogSheet').hidden = false;
    };
    $('btnCloseCatalog').onclick = () => { $('deviceCatalogSheet').hidden = true; };
    $('catalogSearchInput').addEventListener('input', renderDeviceCatalog);
    document.querySelectorAll('[data-cfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.catalogFilter = btn.dataset.cfilter;
        document.querySelectorAll('[data-cfilter]').forEach((b) => b.classList.toggle('active', b === btn));
        renderDeviceCatalog();
      });
    });
    $('btnStudioSearchPlace').onclick = searchStudioPlace;
    $('stPlaceSearch').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); searchStudioPlace(); } });
    $('btnStudioDetectCoord').onclick = () => {
      const parsed = window.FrameExifEngine.parseCoordinates($('stCoordPaste').value);
      if (parsed) {
        setStudioCoords(parsed.lat, parsed.lon, true);
        $('stCoordPaste').value = '';
      } else {
        toast('Koordinat tidak terdeteksi.');
      }
    };
    $('stLat').addEventListener('change', () => setStudioCoords($('stLat').value, $('stLon').value, true));
    $('stLon').addEventListener('change', () => setStudioCoords($('stLat').value, $('stLon').value, true));
    $('btnStudioClearGps').onclick = () => {
      state.studioRemoveGps = true;
      $('stLat').value = '';
      $('stLon').value = '';
      if (state.studioMarker) { state.studioMarker.remove(); state.studioMarker = null; }
      $('stLocStatus').textContent = 'GPS akan dihapus saat disimpan.';
    };
    $('btnStudioTimeNow').onclick = () => {
      const now = new Date();
      const p = (n) => String(n).padStart(2, '0');
      $('stDate').value = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
      $('stTime').value = `${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`;
    };
    ['stPrefix', 'stStartNum', 'stPadding'].forEach((id) => $(id).addEventListener('input', syncRenamePreview));
    $('btnStudioRandomSeq').onclick = () => {
      const pad = Number($('stPadding').value) || 4;
      const lo = Math.pow(10, pad - 1);
      const hi = Math.pow(10, pad) - 100;
      $('stStartNum').value = String(lo + Math.floor(Math.random() * Math.max(10, hi - lo)));
      syncRenamePreview();
    };
    $('stJpegQuality').addEventListener('input', () => {
      $('stQualityLabel').textContent = `${$('stJpegQuality').value}%`;
    });
    $('btnStudioNewAlbum').onclick = () => createNewAlbumPrompt(true);

    /* Backdrop Dismiss & Escape Key */
    ['settingsSheet', 'searchSheet', 'albumManageSheet', 'coverPickerSheet', 'exifStudioSheet', 'deviceCatalogSheet'].forEach((id) => {
      const el = $(id);
      el?.addEventListener('click', (e) => {
        if (e.target === el) el.hidden = true;
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!$('deviceCatalogSheet').hidden) $('deviceCatalogSheet').hidden = true;
        else if (!$('exifStudioSheet').hidden) $('exifStudioSheet').hidden = true;
        else if (!$('viewerExifSheet').hidden) $('viewerExifSheet').hidden = true;
        else if (!$('viewerModal').hidden) closeViewer();
        else if (!$('settingsSheet').hidden) $('settingsSheet').hidden = true;
        else if (!$('searchSheet').hidden) $('searchSheet').hidden = true;
        else if (!$('coverPickerSheet').hidden) $('coverPickerSheet').hidden = true;
        else if (!$('albumManageSheet').hidden) $('albumManageSheet').hidden = true;
      } else if (!$('viewerModal').hidden) {
        if (e.key === 'ArrowRight' && state.viewerIndex < state.viewerList.length - 1) { state.viewerIndex++; renderViewerItem(); }
        else if (e.key === 'ArrowLeft' && state.viewerIndex > 0) { state.viewerIndex--; renderViewerItem(); }
      }
    });

    /* Infinite Scroll Pagination Sentinel for Tab Foto */
    const sentinel = $('photosLoadMoreSentinel');
    if (sentinel && typeof IntersectionObserver !== 'undefined') {
      const paginator = new IntersectionObserver((entries) => {
        if (entries[0]?.isIntersecting && state.tab === 'photos') {
          const total = getPhotoTabItems().length;
          if (state.photosLimit < total) {
            state.photosLimit += 90;
            renderPhotosTab();
          }
        }
      }, { rootMargin: '500px 0px' });
      paginator.observe(sentinel);
    }

    /* Initial Library Load */
    await reloadLibrary();
    if (!window.GFStorage.isNativeAndroid() && state.allItems.length === 0 && !localStorage.getItem('gf_samples_seeded')) {
      try {
        localStorage.setItem('gf_samples_seeded', '1');
        await window.GFStorage.loadInteractiveSamples();
        await reloadLibrary();
      } catch (_) {}
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
