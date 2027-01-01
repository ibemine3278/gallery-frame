/* ==========================================================================
   Gallery Frame — Dual-Mode Media Storage Bridge
   1. Native Android Mode (Capacitor GalleryBridge Plugin -> MediaStore)
   2. Web / PC Browser Mode (File System Access API + IndexedDB + Sample Studio)
   ========================================================================== */
(() => {
  'use strict';

  const DB_NAME = 'gallery_frame_storage_v1';
  const STORE_MEDIA = 'media_items';
  const PREFS_KEY = 'gf_user_prefs_v1';

  const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif']);
  const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'm4v', '3gp', 'ogg', 'ogv', 'mkv', 'avi']);

  const extOf = (name) => (String(name || '').split('.').pop() || '').toLowerCase();
  const isImageExt = (ext) => IMAGE_EXTS.has(ext);
  const isVideoExt = (ext) => VIDEO_EXTS.has(ext);

  function isNativeAndroid() {
    return Boolean(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
  }

  function getNativePlugin() {
    return window.Capacitor?.Plugins?.GalleryBridge || null;
  }

  /* ---- Persistent Preferences (Favorites, Trash, Album Covers/Aliases/Pins/Hidden, Tab Foto Sources) ---- */
  function loadPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      return {
        photoSources: Array.isArray(raw.photoSources) ? raw.photoSources : null,
        favorites: Array.isArray(raw.favorites) ? raw.favorites : [],
        trashed: raw.trashed && typeof raw.trashed === 'object' ? raw.trashed : {},
        albums: raw.albums && typeof raw.albums === 'object' ? raw.albums : {},
        virtualAlbums: Array.isArray(raw.virtualAlbums) ? raw.virtualAlbums : ['Frame Studio'],
        gridDense: Boolean(raw.gridDense)
      };
    } catch (_) {
      return { photoSources: null, favorites: [], trashed: {}, albums: {}, virtualAlbums: ['Frame Studio'], gridDense: false };
    }
  }

  function savePrefs(prefs) {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch (_) {}
  }

  /* ---- IndexedDB for Web Imported & Creative Studio Saved Media ---- */
  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_MEDIA)) {
          db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function dbGetAll() {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_MEDIA, 'readonly');
        const req = tx.objectStore(STORE_MEDIA).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return [];
    }
  }

  async function dbPut(record) {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      tx.objectStore(STORE_MEDIA).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function dbDelete(id) {
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_MEDIA, 'readwrite');
        tx.objectStore(STORE_MEDIA).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {}
  }

  /* ---- Active Runtime Media Registry ---- */
  let mountedRootHandle = null; // FileSystemDirectoryHandle when user mounts a real PC folder
  const mountedFolderHandles = new Map(); // folderName -> FileSystemDirectoryHandle
  const runtimeUrls = new Map(); // id -> objectURL

  function makeUrl(id, blob) {
    if (runtimeUrls.has(id)) return runtimeUrls.get(id);
    const u = URL.createObjectURL(blob);
    runtimeUrls.set(id, u);
    return u;
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  function base64ToBlob(b64, mimeType = 'image/jpeg') {
    const bin = atob(b64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mimeType });
  }

  /* ---- Load All Media Items (Combines Native Android OR Mounted Folder + IndexedDB) ---- */
  async function scanAllMedia() {
    if (isNativeAndroid() && getNativePlugin()) {
      const plugin = getNativePlugin();
      const perm = await plugin.requestPermissions();
      if (!perm || perm.granted === false) {
        return { items: [], needsPermission: true, mode: 'android' };
      }
      const res = await plugin.listMedia({ limit: 1500 });
      const rawItems = res?.items || [];
      const items = rawItems.map((m) => {
        const ext = extOf(m.name);
        const isVideo = m.mediaType === 'video' || isVideoExt(ext);
        const fullUrl = m.path && window.Capacitor.convertFileSrc ? window.Capacitor.convertFileSrc(m.path) : m.contentUri;
        const thumbUrl = m.thumbPath && window.Capacitor.convertFileSrc ? window.Capacitor.convertFileSrc(m.thumbPath) : '';
        return {
          id: `android-${m.id}`,
          nativeId: String(m.id),
          name: m.name,
          folder: m.bucketName || 'Camera',
          type: isVideo ? 'video' : 'image',
          mimeType: m.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg'),
          size: Number(m.size) || 0,
          width: Number(m.width) || 0,
          height: Number(m.height) || 0,
          duration: Number(m.duration) || 0,
          dateModified: Number(m.dateTaken || m.dateModified || Date.now()),
          url: fullUrl,
          thumbUrl,
          path: m.path || '',
          contentUri: m.contentUri || '',
          source: 'android',
          meta: {
            lat: typeof m.lat === 'number' && (m.lat !== 0 || m.lon !== 0) ? m.lat : null,
            lon: typeof m.lon === 'number' && (m.lat !== 0 || m.lon !== 0) ? m.lon : null
          }
        };
      });
      return { items, needsPermission: false, mode: 'android' };
    }

    /* Web / PC Mode: combine any mounted FS directory + IndexedDB items */
    const items = [];
    if (mountedRootHandle) {
      await walkDirectoryHandle(mountedRootHandle, mountedRootHandle.name, items, 0);
    }
    const stored = await dbGetAll();
    for (const rec of stored) {
      if (!rec.blob) continue;
      items.push({
        id: rec.id,
        name: rec.name,
        folder: rec.folder || 'Frame Studio',
        type: rec.type || (isVideoExt(extOf(rec.name)) ? 'video' : 'image'),
        mimeType: rec.mimeType || rec.blob.type || 'image/jpeg',
        size: rec.blob.size,
        width: rec.width || 0,
        height: rec.height || 0,
        duration: rec.duration || 0,
        dateModified: rec.dateModified || Date.now(),
        url: makeUrl(rec.id, rec.blob),
        blob: rec.blob,
        source: 'idb',
        meta: rec.meta || null
      });
    }
    items.sort((a, b) => b.dateModified - a.dateModified);
    return { items, needsPermission: false, mode: mountedRootHandle ? 'fs-handle' : 'web' };
  }

  async function walkDirectoryHandle(dirHandle, folderLabel, outItems, depth) {
    if (depth > 3) return;
    mountedFolderHandles.set(folderLabel, dirHandle);
    try {
      for await (const [entryName, entry] of dirHandle.entries()) {
        if (entryName.startsWith('.')) continue;
        if (entry.kind === 'directory') {
          const subLabel = depth === 0 ? entryName : `${folderLabel}/${entryName}`;
          await walkDirectoryHandle(entry, subLabel, outItems, depth + 1);
        } else if (entry.kind === 'file') {
          const ext = extOf(entryName);
          if (!isImageExt(ext) && !isVideoExt(ext)) continue;
          try {
            const file = await entry.getFile();
            const id = `fs-${folderLabel}-${entryName}-${file.lastModified}`;
            outItems.push({
              id,
              name: file.name,
              folder: folderLabel,
              type: isVideoExt(ext) ? 'video' : 'image',
              mimeType: file.type || (isVideoExt(ext) ? 'video/mp4' : 'image/jpeg'),
              size: file.size,
              width: 0,
              height: 0,
              duration: 0,
              dateModified: file.lastModified || Date.now(),
              url: makeUrl(id, file),
              blob: file,
              fileHandle: entry,
              dirHandle,
              source: 'fs'
            });
          } catch (_) {}
        }
      }
    } catch (_) {}
  }

  /* ---- Pick / Mount Folder on Web ---- */
  async function mountLocalFolder() {
    if (isNativeAndroid() && getNativePlugin()) {
      return await scanAllMedia();
    }
    if (typeof window.showDirectoryPicker === 'function') {
      const handle = await window.showDirectoryPicker({ id: 'gf-media-root', mode: 'readwrite' }).catch((err) => {
        if (err.name === 'AbortError') return null;
        return window.showDirectoryPicker({ id: 'gf-media-root', mode: 'read' });
      });
      if (!handle) return null;
      mountedRootHandle = handle;
      mountedFolderHandles.clear();
      return await scanAllMedia();
    }
    return 'fallback-input';
  }

  /* ---- Import FileList (from <input type="file"> or webkitdirectory) into IndexedDB ---- */
  async function importFileList(fileList, defaultFolder = 'Impor Lokal') {
    let count = 0;
    for (const file of fileList) {
      const ext = extOf(file.name);
      if (!isImageExt(ext) && !isVideoExt(ext)) continue;
      let folder = defaultFolder;
      if (file.webkitRelativePath) {
        const parts = file.webkitRelativePath.split('/').filter(Boolean);
        if (parts.length >= 2) folder = parts[parts.length - 2];
      }
      const id = `idb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${file.name}`;
      const type = isVideoExt(ext) ? 'video' : 'image';
      const meta = type === 'image' && window.FrameExifEngine ? await window.FrameExifEngine.readMetadata(file, file.name) : null;
      await dbPut({
        id,
        name: file.name,
        folder,
        type,
        mimeType: file.type || (type === 'video' ? 'video/mp4' : 'image/jpeg'),
        width: meta?.width || 0,
        height: meta?.height || 0,
        dateModified: file.lastModified || Date.now(),
        blob: file,
        meta
      });
      count++;
    }
    return count;
  }

  /* ---- Read Raw Binary Blob of Any Media Item (Unredacted GPS on Android!) ---- */
  async function getMediaBlob(item) {
    if (!item) throw new Error('Media tidak ditemukan.');
    if (item.blob) return item.blob;
    if (item.fileHandle) {
      const f = await item.fileHandle.getFile();
      item.blob = f;
      return f;
    }
    if (item.source === 'android' && getNativePlugin()) {
      const res = await getNativePlugin().readMediaBase64({
        id: item.nativeId,
        contentUri: item.contentUri,
        path: item.path
      });
      if (res?.base64) {
        return base64ToBlob(res.base64, item.mimeType || 'image/jpeg');
      }
    }
    const resp = await fetch(item.url);
    if (!resp.ok) throw new Error(`Gagal membaca file ${item.name}`);
    return await resp.blob();
  }

  /* ---- Save Edited EXIF Photo Directly into Target Album / Folder ---- */
  async function savePhotoToAlbum({ blob, fileName, albumFolder = 'Frame Studio', dateModified = Date.now() }) {
    const cleanAlbum = String(albumFolder || 'Frame Studio').trim() || 'Frame Studio';

    /* 1. Native Android APK -> Save directly to Pictures/<cleanAlbum> via MediaStore! */
    if (isNativeAndroid() && getNativePlugin()) {
      const base64Data = await blobToBase64(blob);
      const saved = await getNativePlugin().savePhoto({
        base64Data,
        fileName,
        mimeType: blob.type || 'image/jpeg',
        albumFolder: cleanAlbum
      });
      return saved;
    }

    /* 2. Mounted PC Folder with Write Permission -> Write directly to subfolder on disk! */
    if (mountedRootHandle) {
      try {
        let targetDir = mountedFolderHandles.get(cleanAlbum);
        if (!targetDir) {
          targetDir = cleanAlbum === mountedRootHandle.name
            ? mountedRootHandle
            : await mountedRootHandle.getDirectoryHandle(cleanAlbum, { create: true });
          mountedFolderHandles.set(cleanAlbum, targetDir);
        }
        const fileHandle = await targetDir.getFileHandle(fileName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        return { savedToDisk: true, folder: cleanAlbum, fileName };
      } catch (_) {
        /* Fall back cleanly to IndexedDB if folder handle is read-only */
      }
    }

    /* 3. Persistent IndexedDB Virtual Album Storage */
    const meta = window.FrameExifEngine ? await window.FrameExifEngine.readMetadata(blob, fileName) : null;
    const id = `idb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${fileName}`;
    await dbPut({
      id,
      name: fileName,
      folder: cleanAlbum,
      type: 'image',
      mimeType: blob.type || 'image/jpeg',
      width: meta?.width || 0,
      height: meta?.height || 0,
      dateModified,
      blob,
      meta
    });
    return { id, folder: cleanAlbum, fileName };
  }

  /* ---- Permanently Delete Item (From Trash) ---- */
  async function permanentlyDeleteItem(item) {
    if (!item) return;
    if (item.source === 'idb') {
      await dbDelete(item.id);
    } else if (item.source === 'android' && getNativePlugin()) {
      await getNativePlugin().deleteMedia({ id: item.nativeId, contentUri: item.contentUri }).catch(() => {});
    }
    if (runtimeUrls.has(item.id)) {
      try { URL.revokeObjectURL(runtimeUrls.get(item.id)); } catch (_) {}
      runtimeUrls.delete(item.id);
    }
  }

  /* ---- Open Video in External Native Player (or Download on PC) ---- */
  async function openExternalVideo(item) {
    if (!item) return;
    if (isNativeAndroid() && getNativePlugin()) {
      await getNativePlugin().openExternalPlayer({
        contentUri: item.contentUri,
        path: item.path,
        mimeType: item.mimeType || 'video/*'
      });
      return true;
    }
    const a = document.createElement('a');
    a.href = item.url;
    a.download = item.name;
    a.click();
    return false;
  }

  /* ---- Interactive Sample Gallery Generator (Real EXIF + GPS + Ultra HDR + Video!) ---- */
  async function generateSamplePhoto({ title, palette, folder, fileName, exifFields, daysAgo = 0 }) {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 960;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 1280, 960);
    grad.addColorStop(0, palette[0]);
    grad.addColorStop(0.52, palette[1]);
    grad.addColorStop(1, palette[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1280, 960);

    /* Soft atmospheric sun/moon & horizon silhouettes */
    const sunGrad = ctx.createRadialGradient(920, 280, 20, 920, 280, 340);
    sunGrad.addColorStop(0, 'rgba(255, 250, 230, 0.92)');
    sunGrad.addColorStop(0.35, 'rgba(255, 210, 150, 0.35)');
    sunGrad.addColorStop(1, 'rgba(255, 210, 150, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, 1280, 960);

    ctx.fillStyle = 'rgba(8, 12, 22, 0.28)';
    ctx.beginPath();
    ctx.moveTo(0, 700);
    ctx.quadraticCurveTo(320, 560, 660, 670);
    ctx.quadraticCurveTo(980, 770, 1280, 610);
    ctx.lineTo(1280, 960);
    ctx.lineTo(0, 960);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(5, 8, 16, 0.48)';
    ctx.beginPath();
    ctx.moveTo(0, 780);
    ctx.quadraticCurveTo(440, 690, 860, 760);
    ctx.quadraticCurveTo(1100, 800, 1280, 735);
    ctx.lineTo(1280, 960);
    ctx.lineTo(0, 960);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.font = '600 32px sans-serif';
    ctx.fillText(title, 56, 890);

    const rawBlob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
    canvas.width = 0; canvas.height = 0;

    let finalBlob = rawBlob;
    if (window.FrameExifEngine && window.piexif && exifFields) {
      try {
        const res = await window.FrameExifEngine.processAndWriteExif(rawBlob, fileName, exifFields);
        finalBlob = res.blob;
      } catch (_) {}
    }

    const ts = Date.now() - daysAgo * 86400000;
    const meta = window.FrameExifEngine ? await window.FrameExifEngine.readMetadata(finalBlob, fileName) : null;
    await dbPut({
      id: `sample-${fileName}`,
      name: fileName,
      folder,
      type: 'image',
      mimeType: 'image/jpeg',
      width: 1280,
      height: 960,
      dateModified: ts,
      blob: finalBlob,
      meta
    });
  }

  async function generateSampleVideo() {
    if (typeof MediaRecorder === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : MediaRecorder.isTypeSupported('video/webm')
      ? 'video/webm'
      : '';
    if (!mime || typeof canvas.captureStream !== 'function') return;

    const stream = canvas.captureStream(24);
    const chunks = [];
    const rec = new MediaRecorder(stream, { mimeType: mime });
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

    const done = new Promise((resolve) => { rec.onstop = resolve; });
    rec.start();
    const totalFrames = 48;
    for (let f = 0; f < totalFrames; f++) {
      const t = f / totalFrames;
      const g = ctx.createLinearGradient(0, 0, 640, 360);
      g.addColorStop(0, '#0f2027');
      g.addColorStop(0.5, '#203a43');
      g.addColorStop(1, '#2c5364');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 640, 360);

      const x = 110 + t * 420;
      const y = 175 + Math.sin(t * Math.PI * 2) * 36;
      const orb = ctx.createRadialGradient(x, y, 6, x, y, 76);
      orb.addColorStop(0, 'rgba(110, 210, 255, 0.95)');
      orb.addColorStop(1, 'rgba(110, 210, 255, 0)');
      ctx.fillStyle = orb;
      ctx.fillRect(0, 0, 640, 360);

      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = '600 20px sans-serif';
      ctx.fillText('Frame Motion Clip · Sunset Waves', 28, 326);
      await new Promise((r) => setTimeout(r, 28));
    }
    rec.stop();
    await done;
    const blob = new Blob(chunks, { type: 'video/webm' });
    if (blob.size > 0) {
      await dbPut({
        id: 'sample-VID_20261230_1745.webm',
        name: 'VID_20261230_1745.webm',
        folder: 'DCIM/Camera',
        type: 'video',
        mimeType: 'video/webm',
        width: 640,
        height: 360,
        duration: 2.0,
        dateModified: Date.now() - 3600000 * 6,
        blob,
        meta: null
      });
    }
  }

  async function loadInteractiveSamples() {
    const samples = [
      {
        title: 'Senja Bundaran HI · Jakarta',
        palette: ['#1a2a6c', '#b21f1f', '#fdbb2d'],
        folder: 'DCIM/Camera',
        fileName: 'IMG_20261231_1742.jpg',
        daysAgo: 0,
        exifFields: {
          meta: true, clean: true, make: 'Apple', model: 'iPhone 17 Pro',
          lens: 'iPhone 17 Pro back triple camera 6.765mm f/1.78',
          aperture: '1.78', shutter: '1/250', iso: '80', focal: '6.765', flash: 'not-fired',
          date: '2026-12-31', time: '17:42:10', description: 'Golden hour di pusat kota Jakarta',
          lat: '-6.1944', lon: '106.8229', hdrMode: 'add', hdrMax: 1.2,
          extras: { focal35: 24, metering: 'Pattern', program: 'Normal', wb: 'Auto' }
        }
      },
      {
        title: 'Kabut Pagi Ciwidey · Bandung',
        palette: ['#134e5e', '#2b7a78', '#71b280'],
        folder: 'DCIM/Camera',
        fileName: 'IMG_20261230_0615.jpg',
        daysAgo: 1,
        exifFields: {
          meta: true, clean: true, make: 'SONY', model: 'ILCE-7M4',
          lens: 'FE 24-70mm F2.8 GM II',
          aperture: '2.8', shutter: '1/500', iso: '100', focal: '35', flash: 'not-fired',
          date: '2026-12-30', time: '06:15:22', description: 'Udara pagi perkebunan teh Ciwidey',
          lat: '-7.1662', lon: '107.4021', hdrMode: 'keep',
          extras: { focal35: 35, metering: 'Pattern', program: 'Aperture', wb: 'Auto' }
        }
      },
      {
        title: 'Pantai Uluwatu · Bali',
        palette: ['#0f2027', '#2c5364', '#f2994a'],
        folder: 'Frame Studio',
        fileName: 'FRAME_1001.jpg',
        daysAgo: 2,
        exifFields: {
          meta: true, clean: true, make: 'Apple', model: 'iPhone 17 Pro Max',
          lens: 'iPhone 17 Pro Max back triple camera 15.7mm f/2.8',
          aperture: '2.8', shutter: '1/1000', iso: '64', focal: '15.7', flash: 'not-fired',
          date: '2026-12-29', time: '18:08:45', description: 'Hasil ekspor Ultra HDR dari Frame Studio',
          lat: '-8.8291', lon: '115.0849', hdrMode: 'add', hdrMax: 1.6,
          extras: { focal35: 100, metering: 'Pattern', program: 'Normal', wb: 'Auto' }
        }
      },
      {
        title: 'Shibuya Crossing · Tokyo',
        palette: ['#141e30', '#243b55', '#6a82fb'],
        folder: 'Liburan Jepang',
        fileName: 'DSC_0842.jpg',
        daysAgo: 5,
        exifFields: {
          meta: true, clean: true, make: 'FUJIFILM', model: 'X100VI',
          lens: 'Fujinon 23mm F2 II',
          aperture: '2.0', shutter: '1/125', iso: '640', focal: '23', flash: 'not-fired',
          date: '2026-12-26', time: '20:30:00', description: 'Malam lampu neon di Shibuya',
          lat: '35.6595', lon: '139.7004', hdrMode: 'keep',
          extras: { focal35: 35 }
        }
      },
      {
        title: 'Malioboro Street · Yogyakarta',
        palette: ['#3a1c71', '#d76d77', '#ffaf7b'],
        folder: 'Folder A',
        fileName: 'RAW_EXPORT_01.jpg',
        daysAgo: 3,
        exifFields: {
          meta: false, clean: false, hdrMode: 'keep'
        }
      },
      {
        title: 'Kopi Sore · Folder A (Tanpa EXIF)',
        palette: ['#232526', '#414345', '#c79081'],
        folder: 'Folder A',
        fileName: 'RAW_EXPORT_02.jpg',
        daysAgo: 3,
        exifFields: {
          meta: false, clean: false, hdrMode: 'keep'
        }
      },
      {
        title: 'Kiriman Teman · WhatsApp',
        palette: ['#1d4350', '#4b6cb7', '#a43931'],
        folder: 'WhatsApp Images',
        fileName: 'IMG-20261228-WA0014.jpg',
        daysAgo: 3,
        exifFields: {
          meta: false, clean: false, hdrMode: 'keep'
        }
      }
    ];

    for (const s of samples) {
      await generateSamplePhoto(s);
    }
    await generateSampleVideo();
  }

  /* ---- Native Android System Insets & Status Bar Theme ---- */
  async function syncSystemChrome(isDark) {
    if (!isNativeAndroid() || !getNativePlugin()) return;
    const plugin = getNativePlugin();
    try {
      await plugin.setStatusBarStyle({ dark: Boolean(isDark) });
    } catch (_) {}
    try {
      const insets = await plugin.getSystemInsets();
      if (insets) {
        const top = Math.max(0, Number(insets.top) || 0);
        const bottom = Math.max(0, Number(insets.bottom) || 0);
        if (top > 0) document.documentElement.style.setProperty('--safe-top', `${top}px`);
        if (bottom > 0) document.documentElement.style.setProperty('--safe-bottom', `${bottom}px`);
      }
    } catch (_) {}
  }

  /* ---- Concurrency-Bounded Native Thumbnail Resolver (Max 3 at a time -> Zero OOM!) ---- */
  const thumbPending = new Map();
  const thumbQueue = [];
  let thumbRunning = 0;

  function pumpThumbQueue() {
    while (thumbRunning < 3 && thumbQueue.length > 0) {
      const job = thumbQueue.shift();
      thumbRunning++;
      job()
        .catch(() => {})
        .finally(() => {
          thumbRunning--;
          pumpThumbQueue();
        });
    }
  }

  function resolveThumbnail(item) {
    if (!item) return Promise.resolve('');
    if (item.thumbUrl) return Promise.resolve(item.thumbUrl);
    if (item.source !== 'android' || !getNativePlugin()) {
      return Promise.resolve(item.type === 'image' ? item.url : '');
    }
    if (thumbPending.has(item.id)) return thumbPending.get(item.id);

    const p = new Promise((resolve) => {
      thumbQueue.push(async () => {
        try {
          const res = await getNativePlugin().getThumbnail({
            id: item.nativeId,
            contentUri: item.contentUri,
            mediaType: item.type
          });
          if (res?.thumbPath && window.Capacitor.convertFileSrc) {
            item.thumbUrl = window.Capacitor.convertFileSrc(res.thumbPath);
            resolve(item.thumbUrl);
            return;
          }
        } catch (_) {}
        resolve('');
      });
      pumpThumbQueue();
    }).finally(() => {
      thumbPending.delete(item.id);
    });

    thumbPending.set(item.id, p);
    return p;
  }

  /* ---- Native Screen-Sized Preview Resolver (Fast Fullscreen View; Full-Res Only On Zoom!) ---- */
  const previewPending = new Map();

  function resolveScreenPreview(item, maxDim = 1600) {
    if (!item || item.type !== 'image') return Promise.resolve('');
    if (item.previewUrl) return Promise.resolve(item.previewUrl);
    if (item.source !== 'android' || !getNativePlugin()) {
      return Promise.resolve(item.url || '');
    }
    if (previewPending.has(item.id)) return previewPending.get(item.id);

    const safeMax = Math.max(720, Math.min(2400, Math.round(Number(maxDim) || 1600)));
    const p = (async () => {
      try {
        const res = await getNativePlugin().getScreenPreview({
          id: item.nativeId,
          contentUri: item.contentUri,
          path: item.path || '',
          maxDim: safeMax
        });
        if (res?.previewPath && window.Capacitor.convertFileSrc) {
          item.previewUrl = window.Capacitor.convertFileSrc(res.previewPath);
          return item.previewUrl;
        }
      } catch (_) {}
      return item.url || '';
    })().finally(() => {
      previewPending.delete(item.id);
    });

    previewPending.set(item.id, p);
    return p;
  }

  window.GFStorage = {
    isNativeAndroid,
    syncSystemChrome,
    resolveThumbnail,
    resolveScreenPreview,
    loadPrefs,
    savePrefs,
    scanAllMedia,
    mountLocalFolder,
    importFileList,
    getMediaBlob,
    savePhotoToAlbum,
    permanentlyDeleteItem,
    openExternalVideo,
    loadInteractiveSamples
  };
})();
