// Standalone native smoke test. Run from the repository after npm install.
// This harness loads the actual pure TS command/arena modules and real WASM.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { createHash } = require('node:crypto')
const path = require('node:path')
const Module = require('node:module')
const { pathToFileURL } = require('node:url')
const ts = require('typescript')
const root = path.resolve(__dirname, '../..')
const physics = path.join(root, 'src/physics')
// Only UU_TO_SCENE is needed from coordinates.ts; avoid Three.js in this lab.
const coordinates = fs.readFileSync(path.join(physics, 'coordinates.ts'), 'utf8')
const scalar = (name) => {
  const match = coordinates.match(new RegExp(`export const ${name} = ([0-9.]+)`))
  assert.ok(match, `Missing ${name}`)
  return Number(match[1])
}
const scale = scalar('SCENE_VEHICLE_LENGTH') / scalar('OCTANE_LENGTH_UU')
const originalLoad = Module._load
const previousTs = require.extensions['.ts']
let buildFreePlayBallState,
  FREE_PLAY_BALL_REVISION,
  registerArenaCollision,
  ARENA_WORLD_BOUNDS,
  ARENA
try {
  Module._load = function (id, parent, main) {
    if (id === './coordinates' && parent?.filename.startsWith(physics + path.sep))
      return { UU_TO_SCENE: scale }
    return originalLoad.call(this, id, parent, main)
  }
  require.extensions['.ts'] = (mod, file) =>
    mod._compile(
      ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      }).outputText,
      file,
    )
  ;({ buildFreePlayBallState, FREE_PLAY_BALL_REVISION } = require(
    path.join(physics, 'freePlayBall.ts'),
  ))
  ;({ ARENA } = require(path.join(physics, 'arenaGeometry.ts')))
  ;({ registerArenaCollision, ARENA_WORLD_BOUNDS } = require(
    path.join(physics, 'arenaCollision.ts'),
  ))
} finally {
  Module._load = originalLoad
  if (previousTs) require.extensions['.ts'] = previousTs
  else delete require.extensions['.ts']
}

let failures = 0
const check = (label, fn) => {
  try {
    fn()
    console.log('PASS', label)
  } catch (e) {
    failures++
    console.error('FAIL', label, e.message)
  }
}
const state = (p, v = [0, 0, 0], ground = true) => ({
  position: p.map((x) => x * scale),
  linearVelocity: v.map((x) => x * scale),
  angularVelocity: [0, 0, 0],
  orientation: { quaternion: [0, 0, 0, 1] },
  isOnGround: ground,
})
const f = [0, 0, -1],
  up = [0, 1, 0],
  car = state([0, 17.03, 0]),
  ball = state([1000, 94.25, 0])
const uu = (a) => a.map((x) => Math.round((x / scale) * 100) / 100)
function probe(label, action, c, b, forward, roof, verify) {
  check(label, () => {
    const next = buildFreePlayBallState(action, c, b, 91.25 * scale, forward, roof)
    assert.ok(next, 'Command rejected')
    const p = uu(next.position),
      v = uu(next.linearVelocity)
    console.log('Command probe:', JSON.stringify({ label, positionUU: p, velocityUU: v }))
    verify(p, v)
  })
}
async function run() {
  console.log(
    'Source:',
    JSON.stringify({
      revision: FREE_PLAY_BALL_REVISION ?? 'MISSING',
      sha256: createHash('sha256')
        .update(fs.readFileSync(path.join(physics, 'freePlayBall.ts')))
        .digest('hex'),
    }),
  )
  probe('source launch', 'launch', car, ball, f, up, (_p, v) =>
    assert.ok(v[1] > 1600, 'Old/insufficient launch velocity'),
  )
  probe('source front wall', 'front', state([4079, 800, 0]), ball, [0, 1, 0], [-1, 0, 0], (p) =>
    assert.ok(p[1] > 1000, 'Front target flattened to field'),
  )
  probe('source front ceiling', 'front', state([0, 2031, 0]), ball, f, [0, -1, 0], (p) =>
    assert.ok(p[1] > 1900, 'Front target flattened to field'),
  )
  probe(
    'source pass moving',
    'pass',
    state([0, 17.03, 0], [1500, 0, 0]),
    state([0, 94.25, -1200]),
    f,
    up,
    (_p, v) => assert.ok(v[0] > 1500, 'Pass not leading moving car'),
  )
  probe('source pass stationary', 'pass', car, state([0, 94.25, -1200]), f, up, (_p, v) =>
    assert.ok(v[2] > 0, 'Pass not toward nose'),
  )

  const { default: create } = await import(
    pathToFileURL(path.join(physics, 'wasm/rocketSim.mjs')).href
  )
  const m = await create()
  const b = ARENA_WORLD_BOUNDS
  const w = new m.PhysicsWorld(
    120,
    b.useCustomBroadphase,
    ...b.min,
    ...b.max,
    b.includeDefaultWalls,
    b.wallExtentX,
    b.wallHeight,
  )
  try {
    registerArenaCollision(m, w)
    w.setBallEnabled(true)
    const capture =
      typeof w.setBallImpactCapture === 'function' &&
      typeof w.getBallImpactStride === 'function' &&
      typeof w.getBallImpactPtr === 'function' &&
      typeof w.getBallImpactCount === 'function'
    if (capture) w.setBallImpactCapture(true)
    const r = w.getBallRadius() * scale
    const ceilingY = ARENA.height
    const centerAtCeiling = ceilingY - r / scale
    console.log(
      'Arena / WASM:',
      JSON.stringify({
        bounds: b,
        ceilingUU: ceilingY,
        radiusUU: r / scale,
        ballImpactStride: capture ? w.getBallImpactStride() : null,
        wasmSHA256: createHash('sha256')
          .update(fs.readFileSync(path.join(physics, 'wasm/rocketSim.wasm')))
          .digest('hex'),
      }),
    )
    const state = (p, v = [0, 0, 0], ground = true) => ({
      position: p.map((x) => x * scale),
      linearVelocity: v.map((x) => x * scale),
      angularVelocity: [0, 0, 0],
      orientation: { quaternion: [0, 0, 0, 1] },
      isOnGround: ground,
    })
    const car = state([0, 17.03, 0]),
      f = [0, 0, -1],
      up = [0, 1, 0]
    const rs = (a) => [a[0] / scale, -a[2] / scale, a[1] / scale]
    const set = (s) => {
      assert.ok(s, 'Expected valid command')
      assert.ok(
        [...s.position, ...s.linearVelocity].every(Number.isFinite),
        'Non-finite command state',
      )
      w.setBallState(...rs(s.position), 1, 0, 0, 0, 1, 0, 0, 0, 1, ...rs(s.linearVelocity), 0, 0, 0)
    }
    const read = () => {
      const a = m.HEAPF32.subarray(w.getBallTelemetryPtr() / 4, w.getBallTelemetryPtr() / 4 + 18)
      return state([a[0], a[2], -a[1]], [a[12], a[14], -a[13]], false)
    }
    const ceilingEvents = () => {
      if (!capture) return []
      const stride = w.getBallImpactStride(),
        ptr = w.getBallImpactPtr() / 4
      const events = []
      for (let i = 0; i < w.getBallImpactCount(); i++) {
        const a = Array.from(m.HEAPF32.subarray(ptr + i * stride, ptr + (i + 1) * stride))
        if (Math.abs(a[2] - ceilingY) < 25 && a[5] < -0.9) events.push(a)
      }
      return events
    }
    const waitForBounce = (label) => {
      const initial = read()
      let previous = initial,
        maxY = initial.position[1] / scale
      let ceilingEventCount = 0,
        reversal = null,
        firstDescending = null
      for (let i = 1; i <= 360; i++) {
        w.step(1)
        const now = read(),
          y = now.position[1] / scale,
          vy = now.linearVelocity[1] / scale
        const py = previous.position[1] / scale,
          pvy = previous.linearVelocity[1] / scale
        maxY = Math.max(maxY, y)
        ceilingEventCount += ceilingEvents().length
        if (!firstDescending && vy < 0) firstDescending = { tick: i, yUU: y, vyUU: vy }
        // A genuine ceiling collision reverses the upward velocity in a single
        // tick near the ceiling. Gravity alone cannot reverse >50 UU/s to
        // <-50 UU/s at 120 Hz. Do not depend on FX/contact-event capture.
        if (
          !reversal &&
          pvy > 50 &&
          vy < -50 &&
          Math.max(py, y) >= centerAtCeiling - 30 &&
          Math.max(py, y) <= centerAtCeiling + 30
        ) {
          reversal = {
            tick: i,
            yUU: y,
            previousYUU: py,
            beforeVyUU: pvy,
            afterVyUU: vy,
          }
        }
        // Allow a few more ticks for event capture to appear independently.
        if (reversal && i >= reversal.tick + 3) break
        previous = now
      }
      const diagnostic = {
        label,
        initialYUU: initial.position[1] / scale,
        initialVyUU: initial.linearVelocity[1] / scale,
        expectedCenterAtCeilingUU: centerAtCeiling,
        maxYUU: maxY,
        firstDescending,
        reversal,
        ceilingEventCount,
      }
      console.log('Bounce diagnostic:', JSON.stringify(diagnostic))
      assert.ok(reversal, `No physical ceiling bounce: ${label}. See Bounce diagnostic above.`)
      if (!ceilingEventCount)
        console.warn(
          'WARN: physical bounce confirmed, but no matching native ceiling impact event (FX/audio telemetry).',
        )
      console.log('PASS physical ceiling bounce:', label)
    }
    for (const y of [94.25, 800, 1900]) {
      const next = buildFreePlayBallState('launch', car, state([1000, y, 0]), r, f, up)
      set(next)
      console.log(
        'Launch requested:',
        JSON.stringify({
          yUU: y,
          spawnYUU: next.position[1] / scale,
          vyUU: next.linearVelocity[1] / scale,
        }),
      )
      check(`native launch ${y}`, () => waitForBounce(`from ${y} UU`))
    }
    set(buildFreePlayBallState('launch', car, state([1000, 94.25, 0]), r, f, up))
    for (let i = 0; i < 3; i++) {
      w.step(30)
      set(buildFreePlayBallState('launch', car, read(), r, f, up))
    }
    check('native repeated launch', () => waitForBounce('after repeated launches'))
    // Fixed impulse independent of command implementation, to distinguish a
    // bad command from missing/incorrect native ceiling collision.
    set({ ...state([1000, 94.25, 0], [0, 2200, 0], false) })
    check('native control impulse 2200 UU/s', () => waitForBounce('direct 2200 UU/s'))
    // Compare the actual native ball with the predicted target. No car body is
    // spawned: this deliberately tests the trajectory, not future car inputs.
    for (const speed of [0, 500, -500, 1500]) {
      const c = state([0, 17.03, 0], [speed, 0, 0])
      set(buildFreePlayBallState('pass', c, state([0, 91.25, -1200]), r, f, up))
      let error = Infinity,
        tick = 0
      for (let k = 1; k <= 240; k++) {
        w.step(1)
        if (k < 30) continue
        const q = read().position.map((x) => x / scale)
        const target = speed
          ? [(speed * k) / 120 + Math.sign(speed) * 200, 111.25, 0]
          : [0, 111.25, -200]
        const e = Math.hypot(...q.map((v, i) => v - target[i]))
        if (e < error) {
          error = e
          tick = k
        }
      }
      check(`native pass ${speed}`, () => assert.ok(error < 1, `Pass ${speed} error ${error} UU`))
      console.log(
        'Pass measurement:',
        speed,
        'UU/s; intercept error',
        error.toFixed(3),
        'UU at',
        tick,
        'ticks',
      )
    }
  } finally {
    w.delete()
  }
}
run()
  .then(() => {
    console.log('Failures:', failures)
    if (failures) process.exitCode = 1
  })
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
