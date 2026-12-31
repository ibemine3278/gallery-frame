/* Gallery Frame — Unified EXIF / XMP / PNG / GPS / Device Catalog Engine. */
(() => {
  'use strict';

  const extOf = (name) => (String(name || '').split('.').pop() || '').toLowerCase();
  const escXml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const asciiOnly = (s) => String(s || '').normalize('NFKD').replace(/[^\x20-\x7e]/g, '').trim();
  const pad2 = (n) => String(n).padStart(2, '0');
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---- 1. Build 127+ Camera & Phone Templates Catalog ---- */
  const curatedTemplates = [
    { id: 'iphone17pro', name: 'Apple iPhone 17 Pro · Utama (24 mm eq.)', make: 'Apple', model: 'iPhone 17 Pro', lens: 'iPhone 17 Pro back triple camera 6.765mm f/1.78', aperture: '1.78', focal: '6.765', focal35: 24, focalPool: ['6.765', '6.80'], source: 'https://support.apple.com/en-us/125090' },
    { id: 'iphone17pro_uw', name: 'Apple iPhone 17 Pro · Ultra Wide', make: 'Apple', model: 'iPhone 17 Pro', lens: 'iPhone 17 Pro back triple camera 2.22mm f/2.2', aperture: '2.2', focal: '2.22', focal35: 13, focalPool: ['2.22', '2.28'] },
    { id: 'iphone17pro_tele', name: 'Apple iPhone 17 Pro · Telephoto 4x', make: 'Apple', model: 'iPhone 17 Pro', lens: 'iPhone 17 Pro back triple camera 15.7mm f/2.8', aperture: '2.8', focal: '15.7', focal35: 100, focalPool: ['15.7', '16.1'] },
    { id: 'iphone17promax', name: 'Apple iPhone 17 Pro Max · Utama (24 mm eq.)', make: 'Apple', model: 'iPhone 17 Pro Max', lens: 'iPhone 17 Pro Max back triple camera 6.765mm f/1.78', aperture: '1.78', focal: '6.765', focal35: 24, focalPool: ['6.765', '6.80'] },
    { id: 'canonr5ii', name: 'Canon EOS R5 Mark II · Body', make: 'Canon', model: 'Canon EOS R5m2', lens: 'RF24-70mm F2.8 L IS USM', aperture: '2.8', focal: '35', focal35: 35 },
    { id: 'nikonz8', name: 'Nikon Z8 · Body', make: 'NIKON CORPORATION', model: 'NIKON Z 8', lens: 'NIKKOR Z 24-70mm f/2.8 S', aperture: '2.8', focal: '50', focal35: 50 },
    { id: 'sonya7iv', name: 'Sony Alpha 7 IV · Body', make: 'SONY', model: 'ILCE-7M4', lens: 'FE 24-70mm F2.8 GM II', aperture: '2.8', focal: '35', focal35: 35 }
  ];

  let cachedTemplates = null;
  function normalizeName(v) {
    return String(v || '').toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
  }
  function numericParts(v) {
    return (String(v ?? '').match(/\d+(?:\.\d+)?/g) || []).map(Number).filter(Number.isFinite);
  }
  function firstNumeric(v) {
    return numericParts(v)[0]?.toString() || '';
  }
  function rangeChoices(v) {
    const nums = numericParts(v);
    if (!nums.length) return [];
    if (nums.length === 1) return [String(nums[0])];
    const values = [nums[0], (nums[0] + nums[nums.length - 1]) / 2, nums[nums.length - 1]];
    return [...new Set(values.map((n) => String(Number(n.toFixed(3)))))];
  }
  function joinBrandModel(brand, model) {
    const b = String(brand || '').trim();
    const m = String(model || '').trim();
    if (!b) return m;
    if (!m) return b;
    return m.toLocaleLowerCase().startsWith(b.toLocaleLowerCase()) ? m : `${b} ${m}`;
  }

  function getTemplates() {
    if (cachedTemplates) return cachedTemplates;
    const rawData = window.deviceTemplateData || { devices: [], presets: [] };
    const deviceRows = new Map((rawData.devices || []).map((d) => [String(d['Device ID']), d]));
    const imported = (rawData.presets || []).map((preset) => {
      const device = deviceRows.get(String(preset['Device ID'])) || {};
      const cameraName = String(preset['Kamera / lensa'] || 'Kamera Utama');
      const brand = String(device.Brand || preset.Brand || device['EXIF Make'] || '').trim();
      const deviceName = String(device['Model (nama pasaran)'] || preset.Model || 'Perangkat');
      let focalChoices = rangeChoices(preset['FocalLength (mm)']);
      if (!focalChoices.length && /apple/i.test(String(device['EXIF Make'] || preset.Brand || '')) && Number(preset.FocalLengthIn35mm) > 0) {
        const est = Number(preset.FocalLengthIn35mm) / 3.5;
        focalChoices = [est, est * 0.99, est * 1.01].map((n) => String(Number(n.toFixed(2))));
      }
      return {
        id: `excel-${preset['Preset ID']}`,
        deviceId: String(preset['Device ID'] || ''),
        type: String(device.Tipe || 'Kamera'),
        brand,
        deviceName,
        cameraName,
        make: String(device['EXIF Make'] || preset.Brand || ''),
        model: String(device['EXIF Model'] || preset.Model || ''),
        lens: String(preset['EXIF LensModel'] || ''),
        focal35: Number(preset.FocalLengthIn35mm) || 0,
        metering: String(preset.MeteringMode || ''),
        program: String(preset.ExposureProgram || ''),
        wb: String(preset.WhiteBalance || ''),
        aperture: firstNumeric(preset.FNumber),
        focal: focalChoices[0] || '',
        focalPool: focalChoices,
        isoMin: Number(preset['ISO min']) || 0,
        isoMax: Number(preset['ISO max']) || 0,
        shutterFast: String(preset['Shutter tercepat'] || ''),
        shutterSlow: String(preset['Shutter terlambat'] || ''),
        verified: /terverifikasi/i.test(String(preset['Status data'] || '')),
        name: `${joinBrandModel(brand, deviceName)} · ${cameraName}`.trim()
      };
    });

    for (const device of deviceRows.values()) {
      if (!imported.some((item) => item.deviceId === String(device['Device ID']))) {
        const brand = String(device.Brand || device['EXIF Make'] || '').trim();
        const deviceName = String(device['Model (nama pasaran)'] || device['EXIF Model']);
        imported.push({
          id: `excel-device-${device['Device ID']}`,
          deviceId: String(device['Device ID']),
          type: String(device.Tipe || 'Kamera'),
          brand,
          deviceName,
          cameraName: 'Bodi perangkat (isi lensa manual)',
          deviceOnly: true,
          make: String(device['EXIF Make'] || device.Brand || ''),
          model: String(device['EXIF Model'] || ''),
          lens: '',
          aperture: '',
          focal: '',
          focalPool: [],
          isoMin: 0,
          isoMax: 0,
          shutterFast: '',
          shutterSlow: '',
          verified: /terverifikasi/i.test(String(device['Status data'] || '')),
          name: `${joinBrandModel(brand, deviceName)} · Bodi`.trim()
        });
      }
    }

    if (!imported.length) {
      cachedTemplates = curatedTemplates.map((c) => ({
        ...c,
        deviceId: c.id,
        type: /apple/i.test(c.make) ? 'Ponsel' : 'Kamera',
        brand: c.make,
        deviceName: c.model,
        cameraName: c.name.split(' · ')[1] || 'Utama',
        verified: true
      }));
      return cachedTemplates;
    }

    cachedTemplates = imported;
    return cachedTemplates;
  }

  /* ---- 2. Realistic Random / Default Exposure Values ---- */
  const isoChoices = [50, 64, 80, 100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600];
  const shutterChoices = ['1/30', '1/60', '1/100', '1/125', '1/250', '1/500', '1/1000', '1/2000'];
  const randomChoice = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function shutterSeconds(val) {
    const text = String(val || '').trim().toLowerCase();
    const frac = text.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
    if (frac) return Number(frac[1]) / Number(frac[2]);
    const mins = text.match(/(\d+(?:\.\d+)?)\s*(?:min|menit)/);
    if (mins) return Number(mins[1]) * 60;
    const secs = text.match(/\d+(?:\.\d+)?/);
    return secs ? Number(secs[0]) : null;
  }

  function templateIsoPool(tpl) {
    const avail = isoChoices.filter((v) => (!tpl.isoMin || v >= tpl.isoMin) && (!tpl.isoMax || v <= tpl.isoMax));
    return avail.length ? avail : isoChoices;
  }

  function templateShutterPool(tpl) {
    const fast = shutterSeconds(tpl.shutterFast);
    const slow = shutterSeconds(tpl.shutterSlow);
    const avail = shutterChoices.filter((v) => {
      const s = shutterSeconds(v);
      return (fast === null || s >= fast) && (slow === null || s <= slow);
    });
    return avail.length ? avail : shutterChoices;
  }

  function generatePresetValues(tpl, randomize = true) {
    if (!tpl) return null;
    const isoPool = templateIsoPool(tpl);
    const shPool = templateShutterPool(tpl);
    if (!randomize) {
      const defIso = isoPool.reduce((best, v) => (Math.abs(v - 100) < Math.abs(best - 100) ? v : best), isoPool[0]);
      const defSh = shPool.includes('1/125') ? '1/125' : shPool[Math.floor(shPool.length / 2)];
      return {
        make: tpl.make || '',
        model: tpl.model || '',
        lens: tpl.lens || '',
        aperture: tpl.aperture || '',
        focal: tpl.focal || '',
        iso: String(defIso),
        shutter: defSh,
        flash: 'not-fired'
      };
    }
    const focalList = tpl.focalPool && tpl.focalPool.length ? tpl.focalPool : [tpl.focal || ''];
    return {
      make: tpl.make || '',
      model: tpl.model || '',
      lens: tpl.lens || '',
      aperture: tpl.aperture || '',
      focal: randomChoice(focalList) || tpl.focal || '',
      iso: String(randomChoice(isoPool)),
      shutter: randomChoice(shPool),
      flash: Math.random() < 0.08 ? 'fired' : 'not-fired'
    };
  }

  /* ---- 3. Smart Coordinate Extractor (Google Maps URLs, DMS, LU/LS/BT/BB, Free Text) ---- */
  function parseCoordinates(inputText) {
    const raw = String(inputText || '').trim();
    if (!raw) return null;
    let s = raw;
    try { s = decodeURIComponent(raw); } catch (_) {}
    s = s.replace(/[\u2212\u2013\u2014]/g, '-');
    const num = '([+-]?\\d+(?:\\.\\d+)?)';
    const ok = (a, b) => {
      const na = Number(a), nb = Number(b);
      return Number.isFinite(na) && Number.isFinite(nb) && Math.abs(na) <= 90 && Math.abs(nb) <= 180 ? { lat: na, lon: nb } : null;
    };
    const hemiSign = (h) => (/^(?:S|W|LS|BB)$/i.test(String(h || '').trim()) ? -1 : 1);
    const isLatHemi = (h) => /^(?:N|S|U|LU|LS)$/i.test(String(h || '').trim());
    const isLonHemi = (h) => /^(?:E|W|T|B|BT|BB)$/i.test(String(h || '').trim());
    let m, r;

    if ((m = s.match(new RegExp(`!3d${num}!4d${num}`))) && (r = ok(m[1], m[2]))) return r;
    if ((m = s.match(new RegExp(`geo:${num}\\s*,\\s*${num}`, 'i'))) && (r = ok(m[1], m[2]))) return r;
    if ((m = s.match(new RegExp(`mlat=${num}[^\\s&]*&mlon=${num}`, 'i'))) && (r = ok(m[1], m[2]))) return r;
    if ((m = s.match(new RegExp(`#map=\\d+\\/${num}\\/${num}`, 'i'))) && (r = ok(m[1], m[2]))) return r;
    if ((m = s.match(new RegExp(`[?&](?:q|query|ll|sll|center|destination|daddr|saddr|loc|point)=\\+?${num}\\s*,\\s*\\+?${num}`, 'i'))) && (r = ok(m[1], m[2]))) return r;
    if ((m = s.match(new RegExp(`@${num},${num}`))) && (r = ok(m[1], m[2]))) return r;

    const dmsToken = /(?:(LU|LS|BT|BB|[NSEW])\s*)?(\d{1,3}(?:[.,]\d+)?)\s*(?:[°º]|deg(?:rees?)?)\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:['′’]|min(?:utes?)?)?\s*)?(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:["″”]|''|sec(?:onds?)?)?\s*)?(LU|LS|BT|BB|[NSEW])?/gi;
    const dmsHits = [];
    for (const hit of s.matchAll(dmsToken)) {
      const hemi = (hit[1] || hit[5] || '').toUpperCase();
      if (!hemi && !hit[3]) continue;
      const deg = Number(String(hit[2]).replace(',', '.'));
      const min = Number(String(hit[3] || '0').replace(',', '.'));
      const sec = Number(String(hit[4] || '0').replace(',', '.'));
      if (!Number.isFinite(deg) || min >= 60 || sec >= 60) continue;
      dmsHits.push({ val: (deg + min / 60 + sec / 3600) * hemiSign(hemi), hemi });
    }
    for (let i = 0; i + 1 < dmsHits.length; i++) {
      const a = dmsHits[i], b = dmsHits[i + 1];
      if (a.hemi && b.hemi) {
        if (isLatHemi(a.hemi) && isLonHemi(b.hemi) && (r = ok(a.val, b.val))) return r;
        if (isLonHemi(a.hemi) && isLatHemi(b.hemi) && (r = ok(b.val, a.val))) return r;
      } else if ((r = ok(a.val, b.val))) return r;
    }

    if ((m = s.match(new RegExp(`^\\(?\\s*${num}\\s*[,;/|\\s]\\s*${num}\\s*\\)?$`))) && (r = ok(m[1], m[2]))) return r;

    for (const hit of s.matchAll(/([+-]?\d{1,2}\.\d{2,10})\s*(?:[,;/|]|\s+)\s*([+-]?\d{1,3}\.\d{2,10})/g)) {
      if ((r = ok(hit[1], hit[2]))) return r;
    }
    return null;
  }

  /* ---- 4. Comprehensive Metadata Reader (for Slide-Up EXIF Reader & Search/Map Index) ---- */
  function formatExposureTime(val) {
    if (!val || !Number.isFinite(Number(val))) return '';
    const n = Number(val);
    if (n >= 1) return `${Number(n.toFixed(2))} s`;
    const denom = Math.round(1 / n);
    return denom > 0 ? `1/${denom} s` : `${n.toFixed(4)} s`;
  }

  async function readSlice(blob, start = 0, end = blob.size) {
    const part = start === 0 && end === blob.size ? blob : blob.slice(start, end);
    try {
      return await part.arrayBuffer();
    } catch (_) {
      await pause(60);
      return await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(r.error || new Error('Gagal membaca file'));
        r.readAsArrayBuffer(part);
      });
    }
  }

  function jpegSize(b) {
    let p = 2;
    while (p + 9 < b.length) {
      if (b[p] !== 0xff) { p++; continue; }
      const m = b[p + 1];
      if (m === 0xff) { p++; continue; }
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
        return { h: (b[p + 5] << 8) | b[p + 6], w: (b[p + 7] << 8) | b[p + 8] };
      }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { p += 2; continue; }
      p += 2 + ((b[p + 2] << 8) | b[p + 3]);
    }
    return null;
  }

  function pngSize(b) {
    if (b.length < 24) return null;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return { w: v.getUint32(16), h: v.getUint32(20) };
  }

  async function readMetadata(blob, fileName = '') {
    const info = {
      make: '',
      model: '',
      cameraDisplay: '',
      lens: '',
      iso: '',
      shutter: '',
      aperture: '',
      focal: '',
      focal35: '',
      flash: '',
      width: 0,
      height: 0,
      megapixels: '',
      dateTaken: null,
      description: '',
      lat: null,
      lon: null,
      isUltraHdr: false
    };
    if (!blob) return info;

    try {
      if (window.FrameHdr) {
        info.isUltraHdr = await window.FrameHdr.detectUltraHdr(blob);
      }
      if (window.exifr) {
        const parsed = await window.exifr.parse(blob, {
          tiff: true,
          exif: true,
          gps: true,
          xmp: true
        }).catch(() => null);

        if (parsed) {
          info.make = String(parsed.Make || '').trim();
          info.model = String(parsed.Model || '').trim();
          info.cameraDisplay = joinBrandModel(info.make, info.model);
          info.lens = String(parsed.LensModel || parsed.Lens || '').trim();
          if (parsed.ISO || parsed.ISOSpeedRatings) info.iso = String(parsed.ISO || parsed.ISOSpeedRatings);
          if (parsed.ExposureTime) info.shutter = formatExposureTime(parsed.ExposureTime);
          if (parsed.FNumber) info.aperture = `ƒ/${Number(Number(parsed.FNumber).toFixed(2))}`;
          if (parsed.FocalLength) info.focal = `${Number(Number(parsed.FocalLength).toFixed(2))} mm`;
          if (parsed.FocalLengthIn35mmFormat) info.focal35 = `${Math.round(parsed.FocalLengthIn35mmFormat)} mm`;
          info.width = Number(parsed.ExifImageWidth || parsed.ImageWidth || 0);
          info.height = Number(parsed.ExifImageHeight || parsed.ImageHeight || 0);
          if (parsed.DateTimeOriginal || parsed.CreateDate) {
            const dt = new Date(parsed.DateTimeOriginal || parsed.CreateDate);
            if (!Number.isNaN(dt.getTime())) info.dateTaken = dt.toISOString();
          }
          if (typeof parsed.ImageDescription === 'string') info.description = parsed.ImageDescription.trim();
          else if (typeof parsed.description === 'string') info.description = parsed.description.trim();
          else if (parsed.description?.value) info.description = String(parsed.description.value).trim();

          if (Number.isFinite(parsed.latitude) && Number.isFinite(parsed.longitude)) {
            info.lat = Number(parsed.latitude);
            info.lon = Number(parsed.longitude);
          }
        }
        if (info.lat === null) {
          const gps = await window.exifr.gps(blob).catch(() => null);
          if (gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude)) {
            info.lat = Number(gps.latitude);
            info.lon = Number(gps.longitude);
          }
        }
      }

      if (!info.width || !info.height) {
        const head = new Uint8Array(await readSlice(blob, 0, Math.min(blob.size, 262144)));
        if (head[0] === 0xff && head[1] === 0xd8) {
          const sz = jpegSize(head);
          if (sz) { info.width = sz.w; info.height = sz.h; }
        } else if (head[0] === 137 && head[1] === 80) {
          const sz = pngSize(head);
          if (sz) { info.width = sz.w; info.height = sz.h; }
        }
      }

      if (info.width > 0 && info.height > 0) {
        const mp = (info.width * info.height) / 1000000;
        info.megapixels = mp >= 1 ? `${mp.toFixed(1)} MP` : `${Math.max(0.1, mp).toFixed(2)} MP`;
      }
    } catch (_) {}

    return info;
  }

  /* ---- 5. Binary EXIF + XMP + PNG + Ultra HDR Writer ---- */
  const strToBytes = (s) => {
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255;
    return b;
  };
  const bytesToStr = (b) => {
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, Math.min(i + 8192, b.length)));
    return s;
  };
  const concatBytes = (parts) => {
    const out = new Uint8Array(parts.reduce((n, c) => n + c.length, 0));
    let pos = 0;
    for (const c of parts) { out.set(c, pos); pos += c.length; }
    return out;
  };
  const CRC32_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      tbl[n] = c >>> 0;
    }
    return tbl;
  })();
  const crc32Bytes = (arr) => {
    let c = 0xffffffff;
    for (let i = 0; i < arr.length; i++) c = CRC32_TABLE[(c ^ arr[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };

  const asRational = (v) => {
    if (!v) return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return null;
    return [Math.round(n * 10000), 10000];
  };
  function gpsRational(decimal) {
    const total = Math.round(Math.abs(Number(decimal)) * 3600 * 10000);
    const deg = Math.floor(total / 36000000);
    const rest = total - deg * 36000000;
    const min = Math.floor(rest / 600000);
    const sec = rest - min * 600000;
    return [[deg, 1], [min, 1], [sec, 10000]];
  }
  function emptyExif() {
    return { '0th': {}, Exif: {}, GPS: {}, Interop: {}, '1st': {}, thumbnail: null };
  }
  function loadExifPayload(rawBytes) {
    if (!rawBytes || !rawBytes.length || !window.piexif) return emptyExif();
    let raw = bytesToStr(rawBytes);
    if (!raw.startsWith('Exif\0\0')) raw = 'Exif\0\0' + raw;
    try { return window.piexif.load(raw); } catch (_) { return emptyExif(); }
  }
  function parseCaptureDate(date, time) {
    const p = String(date || '').split('-').map(Number);
    const t = String(time || '12:00:00').split(':').map(Number);
    if (p.length < 3 || p.some((n) => !Number.isFinite(n))) return null;
    return new Date(p[0], p[1] - 1, p[2], t[0] || 0, t[1] || 0, t[2] || 0);
  }
  function tzOffsetText(d) {
    const off = -d.getTimezoneOffset();
    const sign = off < 0 ? '-' : '+';
    const a = Math.abs(off);
    return `${sign}${pad2(Math.floor(a / 60))}:${pad2(a % 60)}`;
  }
  const METERING = [[/pattern|multi|matrix|evaluative/i, 5], [/center|centre/i, 2], [/spot/i, 3], [/partial/i, 6], [/average/i, 1]];
  const PROGRAM = [[/manual/i, 1], [/aperture/i, 3], [/shutter/i, 4], [/creative/i, 5], [/action/i, 6], [/portrait/i, 7], [/landscape/i, 8], [/normal|auto/i, 2]];
  const codeFrom = (table, text) => {
    for (const [re, code] of table) if (re.test(String(text || ''))) return code;
    return null;
  };
  function registerExtraTags() {
    if (!window.piexif) return;
    const t = window.piexif.TAGS.Exif;
    for (const [k, n] of [[36880, 'OffsetTime'], [36881, 'OffsetTimeOriginal'], [36882, 'OffsetTimeDigitized']]) {
      if (!t[k]) t[k] = { name: n, type: 'Ascii' };
    }
  }
  function setGps(data, fields, when) {
    const G = window.piexif.GPSIFD;
    const lat = Number(fields.lat);
    const lon = Number(fields.lon);
    if (fields.removeGps) {
      data.GPS = {};
    } else if (fields.lat !== '' && fields.lon !== '' && fields.lat != null && fields.lon != null && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      data.GPS = {};
      const g = data.GPS;
      g[G.GPSVersionID] = [2, 3, 0, 0];
      g[G.GPSLatitudeRef] = lat < 0 ? 'S' : 'N';
      g[G.GPSLatitude] = gpsRational(lat);
      g[G.GPSLongitudeRef] = lon < 0 ? 'W' : 'E';
      g[G.GPSLongitude] = gpsRational(lon);
      g[G.GPSMapDatum] = 'WGS-84';
      if (when) {
        const u = new Date(when.getTime());
        g[G.GPSDateStamp] = `${u.getUTCFullYear()}:${pad2(u.getUTCMonth() + 1)}:${pad2(u.getUTCDate())}`;
        g[G.GPSTimeStamp] = [[u.getUTCHours(), 1], [u.getUTCMinutes(), 1], [u.getUTCSeconds(), 1]];
      }
    }
  }

  function buildExif(data, fields, size) {
    registerExtraTags();
    const I = window.piexif.ImageIFD;
    const E = window.piexif.ExifIFD;
    const x = data.Exif;
    const z = data['0th'];

    if (!fields.clean) {
      if (fields.stripAi) {
        delete x[37510];
        for (const k of [270, 271, 272, 305, 315]) {
          if (typeof z[k] === 'string' && /workflow|"class_type"|"inputs"|negative prompt|prompt\s*[:{]|Steps:\s*\d|Sampler:|ComfyUI|Stable Diffusion/i.test(z[k])) delete z[k];
        }
      }
      if (fields.description) {
        const d = asciiOnly(fields.description);
        if (d) z[I.ImageDescription] = d;
      }
      setGps(data, fields, null);
      return data;
    }

    data.thumbnail = null;
    data['1st'] = {};
    delete x[E.MakerNote];
    delete z[I.Software];
    if (fields.stripAi) {
      delete x[37510];
      for (const k of [270, 271, 272, 305, 315]) {
        if (typeof z[k] === 'string' && /workflow|"class_type"|"inputs"|negative prompt|prompt\s*[:{]|Steps:\s*\d|Sampler:|ComfyUI|Stable Diffusion/i.test(z[k])) delete z[k];
      }
    }
    const identityChanged = Boolean(fields.make || fields.model);
    if (identityChanged) for (const tTag of [42032, 42033, 42034, 42035, 42036, 42037]) delete x[tTag];
    if (identityChanged || fields.focal) delete x[41989];
    if (fields.make) z[I.Make] = asciiOnly(fields.make);
    if (fields.model) z[I.Model] = asciiOnly(fields.model);
    if (fields.lens) {
      x[42036] = asciiOnly(fields.lens);
      if (fields.make) x[42035] = asciiOnly(fields.make);
    }
    if (fields.description) {
      const d = asciiOnly(fields.description);
      if (d) z[I.ImageDescription] = d;
    }
    const when = parseCaptureDate(fields.date, fields.time);
    if (when) {
      const e = `${when.getFullYear()}:${pad2(when.getMonth() + 1)}:${pad2(when.getDate())} ${pad2(when.getHours())}:${pad2(when.getMinutes())}:${pad2(when.getSeconds())}`;
      const off = tzOffsetText(when);
      z[I.DateTime] = e;
      x[E.DateTimeOriginal] = e;
      x[E.DateTimeDigitized] = e;
      x[36880] = off;
      x[36881] = off;
      x[36882] = off;
      x[E.SubSecTime] = '00';
      x[E.SubSecTimeOriginal] = '00';
      x[E.SubSecTimeDigitized] = '00';
    }
    if (!x[E.ExifVersion]) x[E.ExifVersion] = '0230';
    if (!x[E.FlashpixVersion]) x[E.FlashpixVersion] = '0100';
    if (!x[E.ColorSpace]) x[E.ColorSpace] = 1;
    if (!x[E.ComponentsConfiguration]) x[E.ComponentsConfiguration] = '\x01\x02\x03\x00';
    if (size && size.w && size.h) {
      x[E.PixelXDimension] = size.w;
      x[E.PixelYDimension] = size.h;
    }
    const f = asRational(fields.aperture);
    if (f) x[E.FNumber] = f;
    if (fields.shutter) {
      const v = String(fields.shutter).replace(/s$/i, '').trim();
      const a = v.split('/').map(Number);
      if (a.length === 2 && a.every(Number.isFinite) && a[1]) x[E.ExposureTime] = [a[0], a[1]];
      else if (Number(v) > 0) x[E.ExposureTime] = asRational(v);
    }
    if (fields.iso && Number(fields.iso) > 0) x[E.ISOSpeedRatings] = Number(fields.iso);
    const fl = asRational(fields.focal);
    if (fl) x[E.FocalLength] = fl;
    const isApple = /apple/i.test(fields.make || String(z[I.Make] || ''));
    if (fields.flash) x[E.Flash] = fields.flash === 'fired' ? 1 : isApple ? 16 : 0;

    x[37380] = [0, 1];
    if (!z[I.XResolution]) { z[I.XResolution] = [72, 1]; z[I.YResolution] = [72, 1]; z[I.ResolutionUnit] = 2; }
    if (!x[41986]) x[41986] = 0;
    if (!x[41990]) x[41990] = 0;
    if (!x[41495]) x[41495] = 2;

    const fNum = Number(fields.aperture), expSec = shutterSeconds(fields.shutter), isoNum = Number(fields.iso), focalNum = Number(fields.focal);
    const srat = (v) => [Math.round(v * 10000), 10000];
    if (fNum > 0) {
      const av = 2 * Math.log2(fNum);
      x[37378] = srat(av);
      x[37381] = srat(av);
      if (expSec > 0 && isoNum > 0) {
        const tv = -Math.log2(expSec);
        x[37377] = srat(tv);
        x[37379] = srat(av + tv - Math.log2(isoNum / 3.125));
      }
    }
    if (focalNum > 0 && fNum > 0) {
      x[42034] = [[Math.round(focalNum * 1000), 1000], [Math.round(focalNum * 1000), 1000], [Math.round(fNum * 1000), 1000], [Math.round(fNum * 1000), 1000]];
    }
    if (fields.extras) {
      if (fields.extras.focal35 > 0) x[41989] = Math.round(fields.extras.focal35);
      const mc = codeFrom(METERING, fields.extras.metering); if (mc) x[37383] = mc;
      const pc = codeFrom(PROGRAM, fields.extras.program); if (pc) x[34850] = pc;
      if (fields.extras.wb) x[41987] = /auto/i.test(fields.extras.wb) ? 0 : 1;
    }
    setGps(data, fields, when);
    return data;
  }

  function buildXmp(d, fields) {
    const x = d.Exif || {}, z = d['0th'] || {};
    const clean = (s) => escXml(String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''));
    const dto = x[36867], off = x[36881] || '';
    let iso = '';
    if (typeof dto === 'string' && /^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d/.test(dto)) {
      iso = dto.slice(0, 10).replace(/:/g, '-') + 'T' + dto.slice(11, 19) + off;
    }
    const make = fields.make || z[271] || '', model = fields.model || z[272] || '', desc = fields.description || z[270] || '';
    const attrs = [
      make && `tiff:Make="${clean(make)}"`,
      model && `tiff:Model="${clean(model)}"`,
      iso && `exif:DateTimeOriginal="${iso}"`,
      iso && `xmp:CreateDate="${iso}"`,
      iso && `photoshop:DateCreated="${iso}"`
    ].filter(Boolean).join(' ');
    const descXml = desc ? `<dc:description><rdf:Alt><rdf:li xml:lang="x-default">${clean(desc)}</rdf:li></rdf:Alt></dc:description>` : '';
    return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:tiff="http://ns.adobe.com/tiff/1.0/" xmlns:exif="http://ns.adobe.com/exif/1.0/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/" ${attrs}>${descXml}</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
  }

  async function convertPngToJpeg(blob, quality = 0.88) {
    const bmp = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    try {
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bmp, 0, 0);
      const out = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));
      if (!out) throw new Error('Gagal mengonversi PNG ke JPEG.');
      return out;
    } finally {
      if (bmp.close) try { bmp.close(); } catch (_) {}
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  async function processAndWriteExif(sourceBlob, origFileName, fields) {
    if (!window.piexif) throw new Error('Pustaka piexif belum termuat. Periksa koneksi internet pada pembukaan pertama.');
    let blob = sourceBlob;
    let ext = extOf(origFileName);
    if (ext === 'png' && fields.convertPng) {
      blob = await convertPngToJpeg(blob, fields.jpegQuality || 0.88);
      ext = 'jpg';
    }

    const isJpeg = ext === 'jpg' || ext === 'jpeg' || blob.type === 'image/jpeg';
    if (!isJpeg && ext !== 'png' && blob.type !== 'image/png') {
      throw new Error(`Format ${origFileName} belum didukung untuk penulisan EXIF (hanya JPG/PNG).`);
    }

    if (isJpeg) {
      let buf = new Uint8Array(await readSlice(blob, 0, Math.min(blob.size, 1048576)));
      if (!(buf[0] === 0xff && buf[1] === 0xd8)) throw new Error(`${origFileName} bukan file JPEG yang valid.`);
      const app1 = (payload) => {
        const l = payload.length + 2;
        if (l > 65535) throw new Error('Ukuran metadata terlalu besar.');
        const out = new Uint8Array(payload.length + 4);
        out[0] = 0xff; out[1] = 0xe1; out[2] = l >> 8; out[3] = l & 255;
        out.set(payload, 4);
        return out;
      };
      let p = 2, existingRaw = null;
      const kept = [];
      while (p + 2 <= blob.size) {
        if (p + 16 > buf.length && buf.length < blob.size) {
          buf = new Uint8Array(await readSlice(blob, 0, Math.min(blob.size, p + 1048576)));
        }
        if (p + 2 > buf.length || buf[p] !== 0xff) break;
        const m = buf[p + 1];
        if (m === 0xda || m === 0xd9) break;
        if (m === 0xff) { p++; continue; }
        if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { p += 2; continue; }
        if (p + 4 > buf.length) break;
        const len = (buf[p + 2] << 8) | buf[p + 3], end = p + 2 + len;
        if (end > blob.size) throw new Error('Segmen JPEG tidak valid.');
        if (end > buf.length) {
          buf = new Uint8Array(await readSlice(blob, 0, Math.min(blob.size, end + 262144)));
        }
        const seg = buf.slice(p, end);
        const head = bytesToStr(seg.subarray(4, Math.min(seg.length, 48)));
        const isExif = m === 0xe1 && head.startsWith('Exif\0');
        const isXmp = m === 0xe1 && (head.startsWith('http://ns.adobe.com/xap/1.0/') || head.startsWith('http://ns.adobe.com/xmp/extension/'));
        const isMpf = m === 0xe2 && head.startsWith('MPF\0');
        if (isExif && !existingRaw) existingRaw = seg.subarray(4);
        kept.push({ m, seg, isExif, isXmp, isMpf, hdrXmp: isXmp && bytesToStr(seg).includes('hdrgm'), com: m === 0xfe });
        p = end;
      }
      const size = jpegSize(buf);
      buf = null;

      let built, exif = '';
      const baseExif = loadExifPayload(existingRaw);
      if (fields.meta) {
        try { built = buildExif(baseExif, fields, size); exif = window.piexif.dump(built); }
        catch (_) { built = buildExif(emptyExif(), fields, size); exif = window.piexif.dump(built); }
      } else {
        built = baseExif;
      }

      let scanEnd = blob.size, origGain = null;
      if (p + 4 < blob.size && (kept.some((k) => k.isMpf || k.hdrXmp) || blob.size - p > 32)) {
        const tailWin = kept.some((k) => k.isMpf || k.hdrXmp) ? 2097152 : 262144;
        const tailStart = Math.max(p + 4, blob.size - tailWin);
        const tailBuf = new Uint8Array(await readSlice(blob, tailStart, blob.size));
        for (let q = 0; q + 3 < tailBuf.length; q++) {
          if (tailBuf[q] === 0xff && tailBuf[q + 1] === 0xd9 && tailBuf[q + 2] === 0xff && tailBuf[q + 3] === 0xd8) {
            const g = tailBuf.subarray(q + 2);
            if (g.length > 4 && bytesToStr(g.subarray(0, Math.min(g.length, 4096))).includes('hdrgm')) {
              scanEnd = tailStart + q + 2;
              if (fields.hdrMode === 'keep') origGain = tailBuf.slice(q + 2);
              break;
            }
          }
        }
      }

      const bodySlice = blob.slice(p, scanEnd);
      const first = kept.length && kept[0].m === 0xe0 ? [kept.shift().seg] : [];
      let gm = null;
      if (fields.hdrMode === 'add' && window.FrameHdr) gm = await window.FrameHdr.gainMap(blob, fields.hdrMax || 1);
      else if (fields.hdrMode === 'keep' && origGain) gm = origGain;

      const writeXmp = Boolean(fields.meta || gm);
      let xs = buildXmp(built, fields);
      if (gm && window.FrameHdr) xs = window.FrameHdr.mergeXmp(xs, gm.length);
      const xmpPayload = concatBytes([strToBytes('http://ns.adobe.com/xap/1.0/\0'), new TextEncoder().encode(xs)]);
      const keep = kept.filter((k) => !(k.isMpf || (k.com && fields.stripAi) || (k.isExif && fields.meta) || (k.isXmp && (writeXmp || (fields.hdrMode === 'remove' && k.hdrXmp)))));
      const keepSegs = keep.map((k) => k.seg);
      const head = [new Uint8Array([0xff, 0xd8]), ...first, ...(fields.meta ? [app1(strToBytes(exif))] : []), ...(writeXmp ? [app1(xmpPayload)] : [])];
      if (!gm) return { blob: new Blob([...head, ...keepSegs, bodySlice], { type: 'image/jpeg' }), ext: 'jpg' };
      const pre = head.reduce((n, c) => n + c.length, 0);
      const tailLen = keepSegs.reduce((n, c) => n + c.length, 0) + bodySlice.size;
      const total = pre + 90 + tailLen;
      return {
        blob: new Blob([...head, window.FrameHdr.mpf(total, total - (pre + 8), gm.length), ...keepSegs, bodySlice, gm], { type: 'image/jpeg' }),
        ext: 'jpg'
      };
    }

    /* PNG chunk writer */
    const initBuf = new Uint8Array(await readSlice(blob, 0, Math.min(blob.size, 65536)));
    if (initBuf[0] !== 137 || initBuf[1] !== 80) throw new Error('File PNG tidak valid.');
    const size = pngSize(initBuf);
    let winStart = 0, winBuf = initBuf, offset = 8, existingRaw = null;
    const metaChunks = [];
    const ensureRange = async (pos, need) => {
      if (pos >= winStart && pos + need <= winStart + winBuf.length) return;
      winStart = pos;
      winBuf = new Uint8Array(await readSlice(blob, winStart, Math.min(blob.size, winStart + Math.max(1048576, need))));
    };
    while (offset + 12 <= blob.size) {
      await ensureRange(offset, 32);
      const rel = offset - winStart;
      const len = winBuf[rel] * 16777216 + (winBuf[rel + 1] << 16) + (winBuf[rel + 2] << 8) + winBuf[rel + 3];
      const type = String.fromCharCode(winBuf[rel + 4], winBuf[rel + 5], winBuf[rel + 6], winBuf[rel + 7]);
      const end = offset + 12 + len;
      if (end > blob.size) throw new Error('Chunk PNG tidak valid.');
      let oldXmp = false;
      if (type === 'iTXt' && len >= 17) {
        await ensureRange(offset + 8, 17);
        const r2 = offset + 8 - winStart;
        oldXmp = bytesToStr(winBuf.subarray(r2, r2 + 17)) === 'XML:com.adobe.xmp';
      } else if (type === 'eXIf' && !existingRaw) {
        await ensureRange(offset + 8, len);
        const r2 = offset + 8 - winStart;
        existingRaw = winBuf.slice(r2, r2 + len);
      }
      metaChunks.push({ offset, end, type, oldXmp });
      offset = end;
    }
    const baseExif = loadExifPayload(existingRaw);
    let built, exif = '';
    if (fields.meta) {
      try { built = buildExif(baseExif, fields, size); exif = window.piexif.dump(built); }
      catch (_) { built = buildExif(emptyExif(), fields, size); exif = window.piexif.dump(built); }
    } else {
      built = baseExif;
      try { exif = window.piexif.dump(built); } catch (_) { exif = window.piexif.dump(emptyExif()); }
    }
    const xmpBytes = new TextEncoder().encode(buildXmp(built, fields));
    const tiff = exif.startsWith('Exif\0\0') ? exif.slice(6) : exif;
    const payload = strToBytes(tiff);
    const makeChunk = (type, dataBytes) => {
      const out = new Uint8Array(dataBytes.length + 12);
      const view = new DataView(out.buffer);
      view.setUint32(0, dataBytes.length);
      out.set(strToBytes(type), 4);
      out.set(dataBytes, 8);
      view.setUint32(out.length - 4, crc32Bytes(out.subarray(4, out.length - 4)));
      return out;
    };
    const itxt = concatBytes([strToBytes('XML:com.adobe.xmp'), new Uint8Array([0, 0, 0, 0, 0]), xmpBytes]);
    const parts = [blob.slice(0, 8)];
    let inserted = false;
    for (const ch of metaChunks) {
      const keepChunk = ch.type !== 'eXIf' && !ch.oldXmp && !(fields.stripAi && (ch.type === 'tEXt' || ch.type === 'zTXt' || ch.type === 'iTXt'));
      if (keepChunk) parts.push(blob.slice(ch.offset, ch.end));
      if (ch.type === 'IHDR' && !inserted) {
        parts.push(makeChunk('eXIf', payload), makeChunk('iTXt', itxt));
        inserted = true;
      }
    }
    return { blob: new Blob(parts, { type: 'image/png' }), ext: 'png' };
  }

  window.FrameExifEngine = {
    extOf,
    joinBrandModel,
    getTemplates,
    generatePresetValues,
    parseCoordinates,
    readMetadata,
    processAndWriteExif
  };
})();
