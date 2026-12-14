// Generic tagged-property decoding adapted from Benjamin Hajnal's rl-map-editor (MIT). See THIRD_PARTY_NOTICES.md. No mesh or texture payloads.

import { calcsize, latin1, unpackFrom, utf16 } from './binary.mjs'
import { ATOMIC, REFERENCES, walkTags } from './ue3-package.mjs'

function fname(pkg, p) {
  const [index, number] = unpackFrom('<ii', pkg.data, p)
  const base = pkg.names[index]
  return number ? `${base}_${number - 1}` : base
}

// Does the tagged-property list look like it actually starts at `p`? (a name index, instance number,
// then either "None" or a type name ending in "Property"). Used to tell an array-of-structs apart from
// a plain array-of-object-refs, same heuristic as `startsTag` but tuned for mid-list probing.
function looksTagged(pkg, p) {
  if (p + 12 > pkg.data.length) return false
  const [idx, num, typeIdx] = unpackFrom('<iii', pkg.data, p)
  if (!(idx >= 0 && idx < pkg.names.length) || num < 0 || num > 100000) return false
  if (pkg.names[idx] === 'None') return true
  return typeIdx >= 0 && typeIdx < pkg.names.length && pkg.names[typeIdx].endsWith('Property')
}

function readValue(pkg, ptype, extra, p, size) {
  const d = pkg.data
  if (ptype === 'IntProperty') return unpackFrom('<i', d, p)[0]
  if (ptype === 'FloatProperty') return unpackFrom('<f', d, p)[0]
  if (REFERENCES.has(ptype)) return unpackFrom('<i', d, p)[0] // object reference (UE3's signed ref convention)
  if (ptype === 'NameProperty') return fname(pkg, p)
  if (ptype === 'StrProperty') {
    const [n] = unpackFrom('<i', d, p)
    const text =
      n >= 0 ? latin1(d.subarray(p + 4, p + 4 + n)) : utf16(d.subarray(p + 4, p + 4 - 2 * n))
    return text.replace(/\0+$/, '')
  }
  if (ptype === 'ByteProperty') return size === 8 ? fname(pkg, p) : d[p]
  if (ptype === 'StructProperty') {
    const fmt = ATOMIC.get(extra)
    if (fmt && size === calcsize(fmt)) return unpackFrom(fmt, d, p)
    return decode(pkg, p, p + size)[0]
  }
  if (ptype === 'ArrayProperty') {
    const [n] = unpackFrom('<i', d, p)
    let body = p + 4
    if (n === 0) return []
    if (size === 4 + 4 * n) return unpackFrom(`<${n}i`, d, body) // plain object-ref array
    const items = []
    for (let k = 0; k < n; k++) {
      if (!looksTagged(pkg, body)) return `<${n} items, ${size} bytes, undecoded>`
      let item
      ;[item, body] = decode(pkg, body, p + size)
      items.push(item)
    }
    return items
  }
  return `<${ptype} ${size}B, undecoded>`
}

function decode(pkg, start, end) {
  const props = {}
  // `end + 7`: best-effort slack so a tag starting just before `end` still gets read, matching upstream.
  const stopAt = walkTags(
    pkg.data,
    start,
    end + 7,
    (q) => fname(pkg, q),
    (t) => {
      if (t.type === 'BoolProperty') props[t.name] = !!pkg.data[t.at]
      else
        props[t.index === 0 ? t.name : `${t.name}[${t.index}]`] = readValue(
          pkg,
          t.type,
          t.struct,
          t.at,
          t.size,
        )
      return false // never descend twice — readValue already recurses into structs/arrays itself
    },
  )
  return [props, stopAt]
}

/** Decode any object's full tagged-property list into a plain JS object, keyed by property name. */
export function nodeProps(pkg, e) {
  return decode(pkg, pkg.netIndexAt(e) + 4, e.off + e.size)[0]
}
