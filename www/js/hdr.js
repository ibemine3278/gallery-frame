/* Gallery Frame — Ultra HDR Gain Map Builder & Detector (JPEG + MPF + XMP hdrgm). */
(() => {
  'use strict';
  const NS_H = 'http://ns.adobe.com/hdr-gain-map/1.0/';
  const enc = (s) => new TextEncoder().encode(s);
  const cat = (parts) => {
    const o = new Uint8Array(parts.reduce((n, c) => n + c.length, 0));
    let p = 0;
    for (const c of parts) {
      o.set(c, p);
      p += c.length;
    }
    return o;
  };
  const app1 = (payload) => {
    const l = payload.length + 2;
    const o = new Uint8Array(payload.length + 4);
    o[0] = 0xff;
    o[1] = 0xe1;
    o[2] = l >> 8;
    o[3] = l & 255;
    o.set(payload, 4);
    return o;
  };
  const numText = (v) => String(Number(Number(v).toFixed(4)));

  async function gainMap(fileOrBlob, maxLog2 = 1) {
    let bmp = null;
    const c = document.createElement('canvas');
    try {
      try {
        bmp = await createImageBitmap(fileOrBlob, { imageOrientation: 'none', resizeWidth: 512, resizeQuality: 'medium' });
      } catch (_) {
        bmp = await createImageBitmap(fileOrBlob, { imageOrientation: 'none' });
      }
      const s = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
      const w = Math.max(8, Math.round(bmp.width * s));
      const h = Math.max(8, Math.round(bmp.height * s));
      c.width = w;
      c.height = h;
      const x = c.getContext('2d', { willReadFrequently: true });
      if (!x) throw new Error('Canvas 2D tidak tersedia untuk Ultra HDR.');
      x.drawImage(bmp, 0, 0, w, h);
      if (bmp.close) {
        bmp.close();
        bmp = null;
      }
      const d = x.getImageData(0, 0, w, h);
      const a = d.data;
      for (let i = 0; i < a.length; i += 4) {
        const l = (0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2]) / 255;
        const v = Math.round(255 * l * l);
        a[i] = a[i + 1] = a[i + 2] = v;
        a[i + 3] = 255;
      }
      x.putImageData(d, 0, 0);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
      if (!blob) throw new Error('Gagal membuat gain map Ultra HDR.');
      const jpg = new Uint8Array(await blob.arrayBuffer());
      const xmp = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:hdrgm="${NS_H}" hdrgm:Version="1.0" hdrgm:GainMapMin="0" hdrgm:GainMapMax="${numText(maxLog2)}" hdrgm:Gamma="1" hdrgm:OffsetSDR="0.015625" hdrgm:OffsetHDR="0.015625" hdrgm:HDRCapacityMin="0" hdrgm:HDRCapacityMax="${numText(maxLog2)}" hdrgm:BaseRenditionIsHDR="False"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
      return cat([jpg.subarray(0, 2), app1(cat([enc('http://ns.adobe.com/xap/1.0/\0'), enc(xmp)])), jpg.subarray(2)]);
    } finally {
      if (bmp && bmp.close) {
        try { bmp.close(); } catch (_) {}
      }
      c.width = 0;
      c.height = 0;
    }
  }

  function mergeXmp(xs, gmLen) {
    const dir = `<Container:Directory><rdf:Seq><rdf:li rdf:parseType="Resource"><Container:Item Item:Semantic="Primary" Item:Mime="image/jpeg"/></rdf:li><rdf:li rdf:parseType="Resource"><Container:Item Item:Semantic="GainMap" Item:Mime="image/jpeg" Item:Length="${gmLen}"/></rdf:li></rdf:Seq></Container:Directory>`;
    return xs
      .replace('<rdf:Description rdf:about=""', `<rdf:Description rdf:about="" xmlns:Container="http://ns.google.com/photos/1.0/container/" xmlns:Item="http://ns.google.com/photos/1.0/container/item/" xmlns:hdrgm="${NS_H}" hdrgm:Version="1.0"`)
      .replace('</rdf:Description>', dir + '</rdf:Description>');
  }

  function mpf(primarySize, offset2, gmSize) {
    const o = new Uint8Array(90);
    const v = new DataView(o.buffer);
    o[0] = 0xff;
    o[1] = 0xe2;
    v.setUint16(2, 88);
    o.set(enc('MPF\0'), 4);
    const t = 8;
    o.set([0x49, 0x49, 0x2a, 0x00], t);
    v.setUint32(t + 4, 8, true);
    v.setUint16(t + 8, 3, true);
    let e = t + 10;
    v.setUint16(e, 0xb000, true); v.setUint16(e + 2, 7, true); v.setUint32(e + 4, 4, true); o.set(enc('0100'), e + 8); e += 12;
    v.setUint16(e, 0xb001, true); v.setUint16(e + 2, 4, true); v.setUint32(e + 4, 1, true); v.setUint32(e + 8, 2, true); e += 12;
    v.setUint16(e, 0xb002, true); v.setUint16(e + 2, 7, true); v.setUint32(e + 4, 32, true); v.setUint32(e + 8, 50, true); e += 12;
    v.setUint32(e, 0, true); e += 4;
    v.setUint32(e, 0x20030000, true); v.setUint32(e + 4, primarySize, true); v.setUint32(e + 8, 0, true); e += 16;
    v.setUint32(e, 0, true); v.setUint32(e + 4, gmSize, true); v.setUint32(e + 8, offset2, true);
    return o;
  }

  async function detectUltraHdr(blob) {
    if (!blob || blob.size < 32) return false;
    try {
      const headSlice = blob.slice(0, Math.min(blob.size, 131072));
      const bytes = new Uint8Array(await headSlice.arrayBuffer());
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
      const text = new TextDecoder('latin1').decode(bytes);
      return text.includes('hdr-gain-map') || text.includes('hdrgm:') || (text.includes('MPF\0') && text.includes('GainMap'));
    } catch (_) {
      return false;
    }
  }

  window.FrameHdr = { gainMap, mergeXmp, mpf, detectUltraHdr };
})();
