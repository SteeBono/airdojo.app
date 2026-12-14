;(() => {
  'use strict'
  window.sigvaArena?.destroy()
  const P = WebGL2RenderingContext.prototype,
    originals = {},
    meshes = [],
    skipped = {},
    seen = new Set(),
    ids = new WeakMap()
  let nextId = 1,
    active = false,
    deadline = 0,
    bytes = 0,
    calls = 0
  const config = {
    maxBytes: 96 * 1024 * 1024,
    maxBufferBytes: 32 * 1024 * 1024,
    maxMeshes: 500,
    seconds: 2,
    allShaders: false,
  }
  const id = (obj) => {
    if (!obj) return 0
    if (!ids.has(obj)) ids.set(obj, nextId++)
    return ids.get(obj)
  }
  const skip = (reason) => {
    skipped[reason] = (skipped[reason] || 0) + 1
  }
  const programs = new WeakMap()
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  function describe(gl, p) {
    if (programs.has(p)) return programs.get(p)
    const uniforms = Array.from(
      { length: gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) },
      (_, i) => gl.getActiveUniform(p, i).name,
    )
    const attributes = Array.from(
      { length: gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES) },
      (_, i) => gl.getActiveAttrib(p, i).name,
    )
    const pos = attributes.find((n) =>
      /^(vertexPosition|a_?position|position|in_?position|aPos|vertexPos)$/i.test(n),
    )
    const arena =
      uniforms.some((n) =>
        /^(fieldHave|fieldDeckA|fieldTurfA|fieldBankA|fieldGlass|fieldNet|cutMin)$/.test(n),
      ) && !uniforms.some((n) => /^(ballBakedTurn|wheelPivot\[0\])$/.test(n))
    const d = {
      uniforms,
      attributes,
      pos,
      arena,
      model: gl.getUniformLocation(p, 'matModel'),
    }
    programs.set(p, d)
    return d
  }
  // COPY_READ_BUFFER is independent of the current VAO and ARRAY_BUFFER.
  function read(gl, buffer) {
    const old = gl.getParameter(gl.COPY_READ_BUFFER_BINDING)
    try {
      gl.bindBuffer(gl.COPY_READ_BUFFER, buffer)
      const size = gl.getBufferParameter(gl.COPY_READ_BUFFER, gl.BUFFER_SIZE)
      if (size > config.maxBufferBytes) throw Error('buffer limit')
      const a = new Uint8Array(size)
      gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, a)
      return a
    } finally {
      gl.bindBuffer(gl.COPY_READ_BUFFER, old)
    }
  }
  function capture(gl, mode, count, type, offset, first, instances = 1) {
    if (!active) return
    if (performance.now() > deadline) {
      active = false
      return
    }
    calls++
    if (![gl.TRIANGLES, gl.TRIANGLE_STRIP, gl.TRIANGLE_FAN].includes(mode)) return
    if (instances !== 1) {
      skip('instanced')
      return
    }
    if (
      !count ||
      count > 3000000 ||
      meshes.length >= config.maxMeshes ||
      bytes >= config.maxBytes
    ) {
      skip('capture limit')
      return
    }
    const p = gl.getParameter(gl.CURRENT_PROGRAM)
    if (!p) return
    const d = describe(gl, p)
    if (!config.allShaders && !d.arena) return
    if (!d.pos) {
      skip('unknown position attribute: ' + d.attributes.join(','))
      return
    }
    const loc = gl.getAttribLocation(p, d.pos),
      q = (key) => gl.getVertexAttrib(loc, key)
    if (!q(gl.VERTEX_ATTRIB_ARRAY_ENABLED) || q(gl.VERTEX_ATTRIB_ARRAY_DIVISOR)) {
      skip('disabled or instanced position')
      return
    }
    const vb = q(gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING),
      size = q(gl.VERTEX_ATTRIB_ARRAY_SIZE),
      at = q(gl.VERTEX_ATTRIB_ARRAY_TYPE)
    if (!vb || size < 3 || at !== gl.FLOAT) {
      skip('unsupported position layout')
      return
    }
    const stride = q(gl.VERTEX_ATTRIB_ARRAY_STRIDE) || size * 4,
      base = gl.getVertexAttribOffset(loc, gl.VERTEX_ATTRIB_ARRAY_POINTER)
    const ib = type == null ? null : gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING)
    if (type != null && !ib) {
      skip('missing index buffer')
      return
    }
    const model = d.model ? Array.from(gl.getUniform(p, d.model)) : identity.slice()
    const key = JSON.stringify([
      id(p),
      id(vb),
      id(ib),
      mode,
      count,
      type,
      offset,
      first,
      stride,
      base,
      model,
    ])
    if (seen.has(key)) return
    seen.add(key)
    const raw = read(gl, vb),
      dv = new DataView(raw.buffer),
      ix = []
    if (ib) {
      const b = read(gl, ib),
        v = new DataView(b.buffer),
        n =
          type === gl.UNSIGNED_BYTE
            ? 1
            : type === gl.UNSIGNED_SHORT
              ? 2
              : type === gl.UNSIGNED_INT
                ? 4
                : 0
      if (!n || offset + count * n > b.length) {
        skip('invalid index range')
        return
      }
      for (let i = 0; i < count; i++) {
        const o = offset + i * n
        ix.push(n === 1 ? v.getUint8(o) : n === 2 ? v.getUint16(o, true) : v.getUint32(o, true))
      }
    } else for (let i = 0; i < count; i++) ix.push(first + i)
    const restart = ib
      ? type === gl.UNSIGNED_BYTE
        ? 255
        : type === gl.UNSIGNED_SHORT
          ? 65535
          : 4294967295
      : -1
    const tri = []
    let run = []
    const flush = () => {
      if (mode === gl.TRIANGLES) {
        for (let i = 0; i + 2 < run.length; i += 3) tri.push(run[i], run[i + 1], run[i + 2])
      } else
        for (let i = 2; i < run.length; i++) {
          if (mode === gl.TRIANGLE_FAN) tri.push(run[0], run[i - 1], run[i])
          else if (i % 2) tri.push(run[i - 1], run[i - 2], run[i])
          else tri.push(run[i - 2], run[i - 1], run[i])
        }
      run = []
    }
    for (const i of ix) {
      if (i === restart) flush()
      else run.push(i)
    }
    flush()
    const positions = [],
      indices = [],
      remap = new Map(),
      min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity]
    for (const i of tri) {
      if (!remap.has(i)) {
        const o = base + i * stride
        if (o < 0 || o + 12 > raw.length) {
          skip('position out of bounds')
          return
        }
        const x = dv.getFloat32(o, true),
          y = dv.getFloat32(o + 4, true),
          z = dv.getFloat32(o + 8, true)
        const a = [
          model[0] * x + model[4] * y + model[8] * z + model[12],
          model[1] * x + model[5] * y + model[9] * z + model[13],
          model[2] * x + model[6] * y + model[10] * z + model[14],
        ]
        if (!a.every(Number.isFinite)) {
          skip('nonfinite position')
          return
        }
        for (let j = 0; j < 3; j++) {
          min[j] = Math.min(min[j], a[j])
          max[j] = Math.max(max[j], a[j])
        }
        remap.set(i, positions.length / 3)
        positions.push(...a)
      }
      indices.push(remap.get(i))
    }
    if (!indices.length) return
    const cost = positions.length * 8 + indices.length * 4
    if (bytes + cost > config.maxBytes) {
      skip('capture limit')
      return
    }
    bytes += cost
    meshes.push({
      id: meshes.length,
      program: id(p),
      uniforms: d.uniforms,
      attributes: d.attributes,
      positionAttribute: d.pos,
      modelMatrix: model,
      modelSource: d.model ? 'matModel' : 'identity-assumed',
      positions,
      indices,
      bounds: { min, max },
    })
  }
  const hook = (name, fn) => {
    if (!P[name]) return
    const old = P[name]
    originals[name] = old
    P[name] = function (...args) {
      try {
        fn(this, ...args)
      } catch (e) {
        skip(String(e.message || e))
      }
      return old.apply(this, args)
    }
  }
  hook('drawElements', (g, m, c, t, o) => capture(g, m, c, t, o, 0))
  hook('drawArrays', (g, m, f, c) => capture(g, m, c, null, 0, f))
  hook('drawElementsInstanced', (g, m, c, t, o, n) => capture(g, m, c, t, o, 0, n))
  hook('drawArraysInstanced', (g, m, f, c, n) => capture(g, m, c, null, 0, f, n))
  const payload = () => ({
    version: 1,
    source: 'SIGVA WebGL2 render geometry',
    coordinateSystem: 'Y-up',
    units: 'native (verify scale)',
    positionsSpace: 'world',
    config: { ...config },
    calls,
    skipped,
    meshes,
  })
  window.sigvaArena = {
    config,
    start(seconds = config.seconds) {
      meshes.length = 0
      seen.clear()
      Object.keys(skipped).forEach((k) => delete skipped[k])
      bytes = 0
      calls = 0
      deadline = performance.now() + seconds * 1000
      active = true
      return 'capture armed'
    },
    stop() {
      active = false
      return this.status()
    },
    status() {
      return {
        active: active && performance.now() < deadline,
        meshes: meshes.length,
        calls,
        bytes,
        skipped: { ...skipped },
        inventory: meshes.map(({ id, program, bounds, positions, indices, modelSource }) => ({
          id,
          program,
          bounds,
          vertices: positions.length / 3,
          triangles: indices.length / 3,
          modelSource,
        })),
      }
    },
    download() {
      active = false
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(payload())], { type: 'application/json' }),
      )
      const a = document.createElement('a')
      a.href = url
      a.download = 'sigva-arena-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    },
    destroy() {
      active = false
      for (const [n, f] of Object.entries(originals)) P[n] = f
      delete window.sigvaArena
    },
  }
  console.info(
    'SIGVA arena capture installed. sigvaArena.start(2), then sigvaArena.status(), sigvaArena.download()',
  )
})()
