// Read-only UE3/UDK parser adapted from Benjamin Hajnal's rl-map-editor (MIT). See THIRD_PARTY_NOTICES.md. No mesh/texture decoding, writing or decompression.

import { calcsize, latin1, unpackFrom, utf16 } from './binary.mjs'

// Struct property layouts serialized as raw bytes rather than nested tagged properties, keyed by
// struct name. `Box` is intentionally absent (format-dependent, never decoded generically here, same
// as upstream) — nothing this tool reads needs it.
export const ATOMIC = new Map(
  Object.entries({
    Vector: '<3f',
    Rotator: '<3i',
    Color: '<4B',
    LinearColor: '<4f',
    Vector2D: '<2f',
    IntPoint: '<2i',
    Guid: '<4I',
    Plane: '<4f',
    Quat: '<4f',
  }),
)

export const REFERENCES = new Set([
  'ObjectProperty',
  'ComponentProperty',
  'ClassProperty',
  'InterfaceProperty',
])

// q starts a property tag or a "None" terminator (an array item that is itself a struct).
export function startsTag(d, names, q, end) {
  const [k] = unpackFrom('<i', d, q)
  if (!(q + 8 <= end && k >= 0 && k < names.length)) return false
  if (names[k] === 'None') return true
  const [typeIdx] = unpackFrom('<i', d, q + 8)
  return (names[typeIdx] ?? '').endsWith('Property')
}

export function walkTags(d, p, end, fname, visit, tagged) {
  while (p + 8 <= end) {
    const name = fname(p)
    if (name === null) return null
    if (name === 'None') return p + 8
    const [size] = unpackFrom('<i', d, p + 16)
    const type = fname(p + 8)
    const [index] = unpackFrom('<i', d, p + 20)
    let struct = null
    p += 24
    if (type === 'StructProperty' || type === 'ByteProperty') {
      struct = fname(p)
      p += 8
    }
    const tag = { name, type, struct, index, at: p, size, end }
    if (visit(tag) !== false && type !== 'BoolProperty') {
      if (type === 'StructProperty' && !ATOMIC.has(struct)) {
        walkTags(d, p, p + size, fname, visit, tagged)
      } else if (type === 'ArrayProperty' && size >= 4) {
        const [n] = unpackFrom('<i', d, p)
        if (n > 0 && tagged(tag)) {
          let q = p + 4
          for (let k = 0; k < n && q !== null; k++)
            q = walkTags(d, q, p + size, fname, visit, tagged)
        } else if (size === 4 + 4 * n) {
          for (let k = 0; k < n; k++)
            visit({
              ...tag,
              type: 'ObjectProperty',
              at: p + 4 + 4 * k,
              size: 4,
            })
        }
      }
    }
    p += type === 'BoolProperty' ? 1 : size
  }
  return p
}

const HAS_STACK = 0x0200000000000000n // RF_HasStack: object carries a script state frame

export class Package {
  /** @param {Uint8Array} buffer Already-decompressed package bytes (see file header: no decompression here). */
  constructor(buffer) {
    this.data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
    this.pos = 0
    const [tag, ver, licensee] = this.unpack('<IHHi')
    this.wideOffsets = licensee >= 22 // Rocket League's own cooked packages use 64-bit export offsets
    if (tag !== 0x9e2a83c1 || (ver !== 868 && ver !== 867)) {
      throw new Error('not a Rocket League workshop map (UE3 package version 867 or 868 expected)')
    }
    this.fstring() // folder name, unused
    const [, ncount, noff, ecount, eoff, icount, ioff] = this.unpack('<I6i')
    this.unpack('<i') // DependsOffset
    this.unpack('<3i') // import/export guids
    this.unpack('<i') // thumbnail table offset
    this.pos += 16 // package guid
    const generations = this.unpack('<i')[0]
    this.pos += 12 * generations // per-generation export/name/net-object counts
    this.unpack('<ii') // engine, cooker version
    const [compression, chunks] = this.unpack('<Ii')
    if (compression || chunks) {
      throw new Error(
        'this .udk file is compressed (zlib/LZO1X). This dev-only extractor deliberately does not ' +
          "implement decompression (see ue3-package.mjs header comment) — both of AirDojo's real " +
          'sample maps are uncompressed, so this path was never needed. Re-save the map uncompressed, ' +
          'or extend this tool if a compressed sample becomes necessary.',
      )
    }

    this.pos = noff
    this.names = []
    for (let k = 0; k < ncount; k++) {
      this.names.push(this.fstring())
      this.pos += 8 // name flags, not needed for reading
    }

    this.pos = ioff
    this.imports = []
    for (let k = 0; k < icount; k++) {
      const classPackage = this.fname()
      const cls = this.fname()
      const [outer] = this.unpack('<i')
      this.imports.push({ classPackage, cls, outer, name: this.fname() })
    }

    this.pos = eoff
    this.exports = []
    for (let k = 0; k < ecount; k++) {
      const [cls, , outer] = this.unpack('<3i')
      const name = this.fname()
      const [, flags, size] = this.unpack('<iQi')
      const off = this.wideOffsets ? Number(this.unpack('<q')[0]) : this.unpack('<i')[0]
      const [, nnet] = this.unpack('<Ii')
      this.pos += 4 * nnet + 16 + 4 // guid + generation net flags tail
      this.exports.push({ cls, outer, name, flags, size, off })
    }
  }

  unpack(fmt) {
    const values = unpackFrom(fmt, this.data, this.pos)
    this.pos += calcsize(fmt)
    return values
  }

  fstring() {
    const [n] = this.unpack('<i')
    const bytes =
      n >= 0
        ? this.data.subarray(this.pos, this.pos + n)
        : this.data.subarray(this.pos, this.pos - 2 * n)
    this.pos += n >= 0 ? n : -2 * n
    return (n >= 0 ? latin1(bytes) : utf16(bytes)).replace(/\0+$/, '')
  }

  fname() {
    const [index, number] = this.unpack('<ii')
    const base = this.names[index]
    return number ? `${base}_${number - 1}` : base
  }

  /** UE3's one signed-int object-reference convention: >0 export (1-based), <0 import, 0 = None. */
  ref(index) {
    if (index > 0) return this.exports[index - 1].name
    if (index < 0) return this.imports[-index - 1].name
    return null
  }

  classOf(e) {
    return this.ref(e.cls) || 'Class'
  }

  // File offset of an object's NetIndex, which precedes its tagged-property list.
  netIndexAt(e) {
    let p = e.off
    if (e.flags & HAS_STACK) {
      const [node] = unpackFrom('<i', this.data, p)
      p += 4 + 4 + 8 + 2 + (node ? 4 : 0) // node, state node, probe mask, latent action, code offset
    }
    if (this.classOf(e).endsWith('Component')) p += 4 // template owner class ("ponytail": name-based heuristic, matches upstream)
    return p
  }

  /** Yields `[name, type, structName, valueOffset, size]` per top-level tagged property of export `e`. */
  *properties(e) {
    this.pos = this.netIndexAt(e) + 4
    const end = e.off + e.size
    while (this.pos < end) {
      const name = this.fname()
      if (name === 'None') return
      const ptype = this.fname()
      let [size] = this.unpack('<ii')
      let structName = null
      if (ptype === 'StructProperty') structName = this.fname()
      else if (ptype === 'ByteProperty') this.fname()
      else if (ptype === 'BoolProperty') size = 1
      yield [name, ptype, structName, this.pos, size]
      this.pos += size
    }
  }

  skipProperties(e) {
    for (const _ of this.properties(e));
    return this.pos
  }

  prop(e, wanted) {
    for (const [name, ptype, structName, off, size] of this.properties(e)) {
      if (name === wanted) return [ptype, structName, off, size]
    }
    return null
  }

  get(e, name, fmt) {
    const p = this.prop(e, name)
    return p ? unpackFrom(fmt, this.data, p[2]) : null
  }

  nativeBounds(e) {
    return unpackFrom('<6f', this.data, this.skipProperties(e))
  }

  /**
   * `[boundsExportIndex, [originXYZ, extentXYZ] as 6 floats]` for an actor's StaticMesh (via
   * `StaticMeshComponent`) or brush (via `CollisionComponent` -> `Brush`) — whichever is present. Used
   * here only for TriggerVolume dimensions (gate/box half-extents), never for StaticMesh geometry.
   */
  shape(actor, cache) {
    const ref =
      this.get(actor, 'StaticMeshComponent', '<i') || this.get(actor, 'CollisionComponent', '<i')
    if (!ref || ref[0] <= 0) return [null, null]
    const comp = this.exports[ref[0] - 1]
    const shapeRef = this.get(comp, 'StaticMesh', '<i') || this.get(comp, 'Brush', '<i')
    if (!shapeRef || shapeRef[0] <= 0) return [null, null]
    const idx = shapeRef[0] - 1
    if (!cache.has(idx)) cache.set(idx, this.nativeBounds(this.exports[idx]))
    return [idx, cache.get(idx)]
  }

  levelIndex() {
    return this.exports.findIndex((e) => this.classOf(e) === 'Level')
  }

  // Export indices of the actors the Level spawns (its `Actors` TTransArray).
  levelList() {
    const e = this.exports[this.levelIndex()]
    const at = this.skipProperties(e)
    const [count] = unpackFrom('<i', this.data, at + 4)
    return unpackFrom(`<${count}i`, this.data, at + 8)
      .filter((r) => r > 0)
      .map((r) => r - 1)
  }

  levelActors() {
    const cache = new Map()
    const actors = []
    for (const i of this.levelList().sort((a, b) => a - b)) {
      const e = this.exports[i]
      const cls = this.classOf(e)
      if (cls === 'WorldInfo' || cls === 'ReachSpec') continue
      const [boundsIndex, bounds] = this.shape(e, cache)
      actors.push({
        i,
        name: e.name,
        cls,
        loc: this.get(e, 'Location', '<3f') || [0, 0, 0],
        rot: this.get(e, 'Rotation', '<3i') || [0, 0, 0],
        scale3d: this.get(e, 'DrawScale3D', '<3f') || [1, 1, 1],
        scale: this.get(e, 'DrawScale', '<f')?.[0] ?? 1,
        boundsIndex,
        bounds, // [originX,Y,Z, extentX,Y,Z] or null
      })
    }
    return actors
  }
}
