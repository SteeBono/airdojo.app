// Read-only binary helpers adapted from Benjamin Hajnal's rl-map-editor (MIT). See THIRD_PARTY_NOTICES.md.

const SIZES = { b: 1, B: 1, h: 2, H: 2, i: 4, I: 4, q: 8, Q: 8, f: 4, d: 8 };
const parsedFormats = new Map();

function fields(fmt) {
  if (!parsedFormats.has(fmt)) {
    const out = [];
    for (const [, n, c] of fmt.replace(/^</, '').matchAll(/(\d*)([a-zA-Z])/g)) {
      const count = n === '' ? 1 : Number(n);
      if (c === 's') out.push(['s', count]);
      else for (let j = 0; j < count; j++) out.push([c, SIZES[c]]);
    }
    parsedFormats.set(fmt, out);
  }
  return parsedFormats.get(fmt);
}

export const calcsize = (fmt) => fields(fmt).reduce((n, [, size]) => n + size, 0);

function view(buf) {
  return new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
}

export function unpackFrom(fmt, buf, off) {
  const dv = view(buf);
  const out = [];
  for (const [c, size] of fields(fmt)) {
    if (off + size > buf.byteLength) throw new RangeError(`unpack ${fmt} past the end at offset ${off}`);
    switch (c) {
      case 'b':
        out.push(dv.getInt8(off));
        break;
      case 'B':
        out.push(dv.getUint8(off));
        break;
      case 'h':
        out.push(dv.getInt16(off, true));
        break;
      case 'H':
        out.push(dv.getUint16(off, true));
        break;
      case 'i':
        out.push(dv.getInt32(off, true));
        break;
      case 'I':
        out.push(dv.getUint32(off, true));
        break;
      case 'q':
        out.push(dv.getBigInt64(off, true));
        break;
      case 'Q':
        out.push(dv.getBigUint64(off, true));
        break;
      case 'f':
        out.push(dv.getFloat32(off, true));
        break;
      case 'd':
        out.push(dv.getFloat64(off, true));
        break;
      case 's':
        out.push(buf.slice(off, off + size));
        break;
      default:
        throw new Error(`unknown struct field code '${c}'`);
    }
    off += size;
  }
  return out;
}

export const latin1 = (bytes) => String.fromCharCode(...bytes);
export const utf16 = (bytes) => String.fromCharCode(...new Uint16Array(bytes.slice().buffer));
