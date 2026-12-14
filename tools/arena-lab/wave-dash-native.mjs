import create from '../../src/physics/wasm/rocketSim.mjs'
const m = await create()
function run(roll, offset, yaw, rollInput = 0) {
  const w = new m.PhysicsWorld(120)
  try {
    const car = w.spawnCarOctane()
    const c = Math.cos((roll * Math.PI) / 180),
      s = Math.sin((roll * Math.PI) / 180)
    w.setCarState(car, 0, 0, 95, 1, 0, 0, 0, c, s, 0, -s, c, 500, 0, -180, 0, 0, 0, 100)
    w.setCarDodgeDeadzone(car, 0.5)
    const state = () =>
      Array.from(m.HEAPF32.subarray(w.getTelemetryPtr() / 4, w.getTelemetryPtr() / 4 + 30))
    let first = -1,
      start = -1,
      at,
      after,
      land = -1,
      highest = 0,
      contacts = []
    for (let t = 0; t < 100; t++) {
      const a = state()
      const n = a.slice(21, 25).reduce((a, b) => a + b, 0)
      if (first < 0 && n > 0) first = t
      if (first >= 0 && t === first + offset) {
        start = t
        at = {
          w: a.slice(21, 25).join(''),
          ground: a[18],
          z: +a[2].toFixed(2),
          vy: +a[13].toFixed(2),
        }
      }
      w.setCarControls(car, 0, 0, 0, yaw, rollInput, t === start, false, false)
      w.step(1)
      const b = state()
      if (t === start)
        after = {
          w: b.slice(21, 25).join(''),
          ground: b[18],
          flip: b[28],
          dbl: b[29],
          vy: +b[13].toFixed(2),
        }
      if (start >= 0 && t >= start && t < start + 12) contacts.push(b.slice(21, 25).join(''))
      if (start >= 0 && b[18] && land < 0) land = t - start
      if (start >= 0 && t >= start) highest = Math.max(highest, b[2])
    }
    return {
      roll,
      offset,
      yaw,
      rollInput,
      first,
      at,
      after,
      land,
      highest: +highest.toFixed(1),
      contacts: contacts.join(' '),
    }
  } finally {
    w.delete()
  }
}
for (const roll of [25, -25, 40, -40])
  for (const o of [0, 2, 4, 6, 8]) console.log(JSON.stringify(run(roll, o, roll > 0 ? 1 : -1)))
console.log('cancel', JSON.stringify(run(25, 2, 1, -1)))
