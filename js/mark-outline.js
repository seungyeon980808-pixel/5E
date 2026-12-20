/** TrueType glyf outlines in em units, SVG baseline origin (positive y down).
 * No I/O. Invalid fonts, missing/empty glyphs and invalid input return null.
 */
export function createMarkOutliner(bytes) {
  const empty = () => null;
  try {
    if (!(bytes instanceof ArrayBuffer)) return empty;
    const v = new DataView(bytes);
    const check = (p, n, end = v.byteLength) => {
      if (!Number.isSafeInteger(p) || !Number.isSafeInteger(n) || p < 0 || n < 0 || p + n > end) throw new RangeError('Invalid TrueType range');
    };
    const u16 = p => { check(p, 2); return v.getUint16(p); };
    const i16 = p => { check(p, 2); return v.getInt16(p); };
    const u32 = p => { check(p, 4); return v.getUint32(p); };
    if (u32(0) !== 0x00010000 && u32(0) !== 0x74727565) return empty;
    const tables = new Map();
    check(12, u16(4) * 16);
    for (let p = 12; p < 12 + u16(4) * 16; p += 16) {
      const tag = String.fromCharCode(...new Uint8Array(bytes, p, 4));
      const start = u32(p + 8), size = u32(p + 12);
      check(start, size); tables.set(tag, { start, end: start + size });
    }
    const table = (name, size) => {
      const t = tables.get(name); if (!t) throw new Error('Missing table');
      check(t.start, size, t.end); return t;
    };
    const head = table('head', 54), maxp = table('maxp', 6);
    const em = u16(head.start + 18), format = i16(head.start + 50), count = u16(maxp.start + 4);
    if (em < 16 || em > 16384 || (format !== 0 && format !== 1)) return empty;
    const loca = table('loca', (count + 1) * (format ? 4 : 2)), glyf = table('glyf', 0), cmap = table('cmap', 4);
    check(cmap.start + 4, u16(cmap.start + 2) * 8, cmap.end);
    const maps = [];
    for (let p = cmap.start + 4; p < cmap.start + 4 + u16(cmap.start + 2) * 8; p += 8) {
      const platform = u16(p), encoding = u16(p + 2);
      if (platform !== 0 && !(platform === 3 && [0, 1, 10].includes(encoding))) continue;
      const s = cmap.start + u32(p + 4); check(s, 4, cmap.end);
      const f = u16(s);
      if (f !== 4 && f !== 12) continue;
      check(s, f === 12 ? 16 : 14, cmap.end);
      const length = f === 12 ? u32(s + 4) : u16(s + 2);
      check(s, length, cmap.end);
      const end = s + length;
      if (f === 4) {
        const n = u16(s + 6) / 2;
        if (!Number.isInteger(n) || !n) throw new Error('Invalid segments');
        check(s, 16 + 8 * n, end);
      } else check(s + 16, u32(s + 12) * 12, end);
      maps.push({ s, f, end });
    }
    maps.sort((a, b) => b.f - a.f);
    const glyphId = cp => {
      for (const { s, f, end } of maps) {
        if (f === 12) {
          for (let p = s + 16; p < s + 16 + u32(s + 12) * 12; p += 12) {
            if (cp >= u32(p) && cp <= u32(p + 4)) {
              const id = u32(p + 8) + cp - u32(p); if (id > 0 && id < count) return id;
            }
          }
        } else if (cp <= 0xffff) {
          const n = u16(s + 6) / 2;
          for (let j = 0; j < n; j++) {
            if (cp > u16(s + 14 + 2 * j) || cp < u16(s + 16 + 2 * n + 2 * j)) continue;
            const delta = i16(s + 16 + 4 * n + 2 * j), rp = s + 16 + 6 * n + 2 * j, ro = u16(rp);
            let id;
            if (!ro) id = (cp + delta) & 65535;
            else {
              const p = rp + ro + 2 * (cp - u16(s + 16 + 2 * n + 2 * j)); check(p, 2, end);
              id = u16(p); if (id) id = (id + delta) & 65535;
            }
            if (id > 0 && id < count) return id;
          }
        }
      }
      return 0;
    };
    const offset = id => format ? u32(loca.start + id * 4) : 2 * u16(loca.start + id * 2);
    const readGlyph = (id, active, budget) => {
      if (id >= count || active.has(id) || active.size >= 24 || --budget.nodes < 0) throw new Error('Invalid composite');
      const a = offset(id), b = offset(id + 1);
      if (b < a) throw new Error('Invalid loca');
      check(glyf.start + a, b - a, glyf.end);
      if (a === b) return [];
      let p = glyf.start + a; const end = glyf.start + b;
      const word = () => { check(p, 2, end); const x = i16(p); p += 2; return x; };
      const unsigned = () => word() & 65535;
      const byte = () => { check(p, 1, end); return v.getUint8(p++); };
      const contours = word(); check(p, 8, end); p += 8;
      if (contours >= 0) {
        const ends = []; let previous = -1;
        for (let j = 0; j < contours; j++) { const e = unsigned(); if (e <= previous) throw new Error('Invalid contour'); ends.push(e); previous = e; }
        const instructions = unsigned(); check(p, instructions, end); p += instructions;
        const n = previous + 1; budget.points -= n; if (budget.points < 0) throw new Error('Too many points');
        const flags = [];
        while (flags.length < n) {
          const f = byte(), repeats = f & 8 ? byte() : 0;
          if (flags.length + repeats + 1 > n) throw new Error('Invalid flags');
          for (let j = 0; j <= repeats; j++) flags.push(f);
        }
        const points = flags.map(f => ({ x: 0, y: 0, on: !!(f & 1) }));
        for (const [axis, short, same] of [['x', 2, 16], ['y', 4, 32]]) {
          let value = 0;
          flags.forEach((f, j) => { value += f & short ? byte() * (f & same ? 1 : -1) : f & same ? 0 : word(); points[j][axis] = value; });
        }
        let start = 0;
        return ends.map(e => { const c = points.slice(start, e + 1); start = e + 1; return c; });
      }
      if (contours !== -1) throw new Error('Invalid contour count');
      active.add(id); const result = []; let flags;
      do {
        flags = unsigned(); const child = unsigned(), xy = flags & 2;
        let arg1, arg2;
        if (flags & 1) { arg1 = xy ? word() : unsigned(); arg2 = xy ? word() : unsigned(); }
        else { arg1 = byte(); arg2 = byte(); if (xy) { if (arg1 > 127) arg1 -= 256; if (arg2 > 127) arg2 -= 256; } }
        let xx = 1, yy = 1, xyM = 0, yx = 0;
        if (flags & 8) xx = yy = word() / 16384;
        else if (flags & 64) { xx = word() / 16384; yy = word() / 16384; }
        else if (flags & 128) { xx = word() / 16384; yx = word() / 16384; xyM = word() / 16384; yy = word() / 16384; }
        const parts = readGlyph(child, active, budget).map(c => c.map(q => ({ x: xx * q.x + xyM * q.y, y: yx * q.x + yy * q.y, on: q.on })));
        let dx = arg1, dy = arg2;
        if (!xy) {
          const parentPoint = result.flat()[arg1], childPoint = parts.flat()[arg2];
          if (!parentPoint || !childPoint) throw new Error('Invalid point attachment');
          dx = parentPoint.x - childPoint.x; dy = parentPoint.y - childPoint.y;
        } else if (flags & 2048) { dx = xx * arg1 + xyM * arg2; dy = yx * arg1 + yy * arg2; }
        if (xy && flags & 4) { dx = Math.round(dx); dy = Math.round(dy); }
        for (const c of parts) result.push(c.map(q => ({ ...q, x: q.x + dx, y: q.y + dy })));
      } while (flags & 32);
      if (flags & 256) { const n = unsigned(); check(p, n, end); }
      active.delete(id); return result;
    };
    const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true });
    const number = n => { if (!Number.isFinite(n)) throw new Error('Invalid coordinate'); return String(Number(n.toFixed(8))); };
    const point = q => `${number(q.x / em)} ${number(-q.y / em)}`;
    return char => {
      try {
        if (typeof char !== 'string' || [...char].length !== 1) return null;
        const cp = char.codePointAt(0);
        if (!(cp >= 0xe000 && cp <= 0xf8ff || cp >= 0xf0000 && cp <= 0xffffd || cp >= 0x100000 && cp <= 0x10fffd)) return null;
        const id = glyphId(cp); if (!id) return null;
        const contours = readGlyph(id, new Set(), { nodes: 1024, points: 100000 });
        const paths = [];
        for (const c of contours) {
          if (!c.length) continue;
          const first = c[0], last = c[c.length - 1];
          const start = first.on ? first : last.on ? last : midpoint(last, first);
          const remaining = first.on ? c.slice(1) : last.on ? c.slice(0, -1) : c.slice();
          remaining.push(start);
          let d = `M${point(start)}`, control = null;
          for (const q of remaining) {
            if (q.on) { d += control ? `Q${point(control)} ${point(q)}` : `L${point(q)}`; control = null; }
            else { if (control) d += `Q${point(control)} ${point(midpoint(control, q))}`; control = q; }
          }
          paths.push(d + 'Z');
        }
        return paths.join('') || null;
      } catch { return null; }
    };
  } catch { return empty; }
}
