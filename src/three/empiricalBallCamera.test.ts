import { describe, expect, it } from 'vitest'
import {
  empiricalCameraTargets,
  empiricalGeometryOffsets,
  empiricalRoofWeights,
  horizontalToVerticalFov,
  solveEmpiricalBallCamera,
  verticalToHorizontalFov,
  type EmpiricalBallCameraInput,
  type EmpiricalBallCameraTracking,
} from './empiricalBallCamera'
import { advanceCameraMode, cameraTransitionCurve } from './ballCameraPose'

const DEG = Math.PI / 180
const U = 2.6 / 120.507
const baseline: EmpiricalBallCameraInput = {
  car: { x: 0, y: 17 * U, z: 0 },
  ball: { x: 0, y: 93.15 * U, z: 1000 * U },
  velocity: { x: 0, y: 0, z: 0 },
  uuToScene: U,
  distance: 270 * U,
  height: 100 * U,
  angleDeg: -3,
  horizontalFov: 110,
  stiffness: 0.4,
  previousTracking: null,
  fallbackYaw: 0,
  aspect: 16 / 9,
  azimuth: 0,
  elevation: 0,
  dtSec: 1 / 60,
  disableSpeedDistance: false,
}
const solve = (overrides: Partial<EmpiricalBallCameraInput> = {}) =>
  solveEmpiricalBallCamera({ ...baseline, ...overrides })
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

// Synthetic independent regression tests, not an assertion of exact SIGVA parity.
describe('empirical Ball Cam integration', () => {
  it('preserves the selected base settings at rest', () => {
    const result = solve().pose
    expect(result.distance).toBeCloseTo(baseline.distance * Math.cos(3 * DEG), 10)
    expect(result.height).toBeGreaterThan(baseline.height + baseline.distance * Math.sin(3 * DEG))
    expect(result.pitch).toBe(-3 * DEG)
    expect(result.horizontalFov).toBeCloseTo(110, 10)
    expect(result.yaw).toBe(0)
    const custom = solve({
      distance: 200 * U,
      height: 150 * U,
      horizontalFov: 95,
      angleDeg: -7,
    }).pose
    expect(custom.distance).toBeCloseTo(200 * U * Math.cos(7 * DEG), 10)
    expect(custom.height).toBeGreaterThan((150 + 200 * Math.sin(7 * DEG)) * U)
    expect(custom.horizontalFov).toBeCloseTo(95, 10)
    expect(custom.pitch).toBeCloseTo(-7 * DEG, 12)
  })
  it('uses the asymmetric elevation response and a pitch dead zone', () => {
    expect(empiricalCameraTargets(-10, 0).pitchOffset).toBe(0)
    expect(empiricalCameraTargets(30, 0).pitchOffset).toBe(0)
    const below = solve({
      car: { x: 0, y: 1500 * U, z: 0 },
      ball: { x: 0, y: 93.15 * U, z: 350 * U },
    }).pose
    const above = solve({
      car: { x: 0, y: 500 * U, z: 0 },
      ball: { x: 0, y: 1500 * U, z: 350 * U },
    }).pose
    expect(below.pitch).toBeLessThan(-30 * DEG)
    expect(below.height).toBeGreaterThan(baseline.height)
    expect(below.distance).toBeLessThan(baseline.distance)
    expect(above.pitch).toBeGreaterThan(0)
    expect(above.height).toBeLessThan(baseline.height)
    expect(above.distance).toBeLessThan(baseline.distance)
  })
  it('converts fitted metres and speed using the existing uu-to-scene scale', () => {
    const targets = empiricalGeometryOffsets(0, 0.5, 0.5 * (1 - baseline.stiffness))
    const p = solve({ velocity: { x: 0, y: 0, z: 1150 * U } }).pose
    expect(p.distance).toBeCloseTo(
      (270 * Math.cos(3 * DEG) + targets.distanceOffsetM * 100) * U,
      10,
    )
    expect(p.height).toBeGreaterThan(
      (100 + 270 * Math.sin(3 * DEG) + targets.heightOffsetM * 100) * U,
    )
    const otherScale = U * 3
    const other = solve({
      uuToScene: otherScale,
      distance: baseline.distance * 3,
      height: baseline.height * 3,
      car: { x: 0, y: baseline.car.y * 3, z: 0 },
      ball: {
        x: 0,
        y: baseline.ball.y * 3,
        z: baseline.ball.z * 3,
      },
      velocity: { x: 0, y: 0, z: 1150 * otherScale },
    }).pose
    expect(other.distance).toBeCloseTo(p.distance * 3, 10)
    expect(other.height).toBeCloseTo(p.height * 3, 10)
    expect(other.horizontalFov).toBeCloseTo(p.horizontalFov, 10)
  })
  it('adds the vertical FOV response without treating the horizontal setting as vertical', () => {
    for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
      const p = solve({ aspect, velocity: { x: 2300 * U, y: 0, z: 0 } }).pose
      const expected = empiricalCameraTargets(0, 2300, true).verticalFovOffset
      expect(
        horizontalToVerticalFov(p.horizontalFov, aspect) - horizontalToVerticalFov(110, 16 / 9),
      ).toBeCloseTo(expected, 10)
      expect(verticalToHorizontalFov(horizontalToVerticalFov(110, aspect), aspect)).toBeCloseTo(
        110,
        10,
      )
    }
  })
  it('extends the arm toward the ball and shortens it when traveling away', () => {
    const toward = solve({ velocity: { x: 0, y: 0, z: 2300 * U } }).pose
    const away = solve({ velocity: { x: 0, y: 0, z: -2300 * U } }).pose
    expect(toward.distance).toBeGreaterThan(baseline.distance)
    expect(away.distance).toBeLessThan(baseline.distance)
    expect(toward.horizontalFov).toBeCloseTo(away.horizontalFov, 10)
  })
  it('uses the native supersonic flag instead of inferring it from boost or speed', () => {
    const velocity = { x: 2100 * U, y: 0, z: 0 }
    const regular = solve({ velocity, isSupersonic: false }).tracking
    const supersonic = solve({ velocity, isSupersonic: true }).tracking
    expect(regular.supersonic).toBe(false)
    expect(supersonic.supersonic).toBe(true)
    expect(supersonic.verticalFovOffset).toBeGreaterThan(regular.verticalFovOffset)
    expect(
      solve({ velocity: { x: 2300 * U, y: 0, z: 0 }, isSupersonic: false }).tracking.supersonic,
    ).toBe(false)
    expect(solve({ velocity, previousTracking: supersonic }).tracking.supersonic).toBe(true)
    expect(
      solve({ velocity: { x: 1900 * U, y: 0, z: 0 }, previousTracking: supersonic }).tracking
        .supersonic,
    ).toBe(false)
  })
  it('disables only the speed-distance term, retaining elevation response and FOV', () => {
    const ball = { x: 0, y: 1000 * U, z: 250 * U }
    const rest = solve({ ball, disableSpeedDistance: true }).pose
    const fast = solve({
      ball,
      disableSpeedDistance: true,
      velocity: { x: 1150 * U, y: 0, z: 0 },
    }).pose
    expect(rest.distance).toBeCloseTo(fast.distance, 10)
    expect(fast.distance).toBeLessThan(baseline.distance)
    expect(fast.horizontalFov).toBeGreaterThan(rest.horizontalFov)
  })
  it('locks yaw only at the numerical singularity, then resumes tracking', () => {
    const prior = solve({ ball: { x: 1000 * U, y: baseline.car.y, z: 0 } }).tracking
    const car = { x: 0, y: 800 * U, z: 0 }
    const lock = solve({
      car,
      ball: { x: 0, y: 0, z: 0 },
      previousTracking: prior,
    }).tracking
    expect(lock.yawLocked).toBe(true)
    expect(lock.yaw).toBeCloseTo(prior.yaw)
    const jitter = solve({
      car,
      ball: { x: 200 * U, y: 0, z: 0 },
      previousTracking: lock,
    }).tracking
    expect(jitter.yawLocked).toBe(false)
    const exit = solve({
      car,
      ball: { x: 0, y: 0, z: -300 * U },
      previousTracking: jitter,
    }).tracking
    expect(exit.yawLocked).toBe(false)
    expect(Math.abs(wrap(exit.yaw - jitter.yaw))).toBeGreaterThan(7 * DEG)
  })
  it('uses the short angular path and preserves the 122 ms response independent of stiffness', () => {
    const initial = solve().tracking
    const previousTracking = { ...initial, yaw: 179 * DEG }
    const yaw = -179 * DEG
    const result = solve({
      previousTracking,
      ball: {
        x: Math.sin(yaw) * 1000 * U,
        y: 0,
        z: Math.cos(yaw) * 1000 * U,
      },
    }).tracking
    expect(wrap(result.yaw - previousTracking.yaw) / DEG).toBeCloseTo(
      2 * (1 - Math.exp(-(1 / 60) / 0.122)),
      10,
    )
    const softer = solve({
      previousTracking,
      stiffness: 0,
      ball: {
        x: Math.sin(yaw) * 1000 * U,
        y: 0,
        z: Math.cos(yaw) * 1000 * U,
      },
    }).tracking
    expect(softer.yaw).toBeCloseTo(result.yaw, 12)
  })
  it('smooths pitch, arm, height and FOV independently of the frame rate', () => {
    const initial = solve().tracking
    const simulate = (fps: number) => {
      let previousTracking: EmpiricalBallCameraTracking = initial
      for (let i = 0; i < fps; i++) {
        previousTracking = solve({
          previousTracking,
          dtSec: 1 / fps,
          ball: { x: 0, y: 1000 * U, z: 300 * U },
          velocity: { x: 0, y: 0, z: 2300 * U },
        }).tracking
      }
      return previousTracking
    }
    const a = simulate(30),
      b = simulate(144)
    expect(a.pitchOffset).toBeCloseTo(b.pitchOffset, 10)
    expect(a.distanceOffset).toBeCloseTo(b.distanceOffset, 10)
    expect(a.heightOffset).toBeCloseTo(b.heightOffset, 10)
    expect(a.verticalFovOffset).toBeCloseTo(b.verticalFovOffset, 10)
  })
  it('applies manual swivel after auto tracking and clamps to the floor', () => {
    const p = solve({ azimuth: Math.PI / 2, elevation: -Math.PI / 6 }).pose
    expect(p.yaw).toBeCloseTo(-Math.PI / 2, 10)
    expect(p.pitch).toBeCloseTo(-3 * DEG + Math.PI / 6, 10)
    expect(p.distance).toBeCloseTo(
      baseline.distance * Math.cos(3 * DEG) * Math.cos(Math.PI / 6),
      10,
    )
    expect(p.height + baseline.car.y).toBeCloseTo(10 * U, 10)
  })
  it('returns finite poses at coincident and extreme vertical positions', () => {
    for (const ball of [baseline.car, { x: 0, y: 1e5, z: 0 }, { x: 0, y: -1e5, z: 0 }]) {
      const result = solve({ ball })
      expect(Object.values(result.pose).every(Number.isFinite)).toBe(true)
      expect(result.pose.distance).toBeGreaterThanOrEqual(40 * U)
      expect(result.pose.height + baseline.car.y).toBeGreaterThanOrEqual(10 * U - 1e-10)
    }
  })
  it('works with the existing live orbit transition and a zero-duration cut', () => {
    const car = solve().pose
    const ball = solve({ ball: { x: 0, y: 0, z: -1000 * U } }).pose
    const start = advanceCameraMode(null, 'car', car, 0, 1)
    const change = advanceCameraMode(start, 'ball', ball, 0, 1)
    expect(change.displayed.yaw).toBeCloseTo(car.yaw)
    const halfway = advanceCameraMode(change, 'ball', ball, 0.25, 1)
    expect(Math.abs(halfway.displayed.yaw)).toBeCloseTo(
      Math.PI * (1 - cameraTransitionCurve(0.5).remaining),
    )
    expect(halfway.displayed.distance).toBeGreaterThan(0)
    expect(advanceCameraMode(halfway, 'ball', ball, 0.25, 1).displayed).toEqual(ball)
    expect(advanceCameraMode(start, 'ball', ball, 0, 2).displayed).toEqual(ball)
  })
})

describe('close-ball / roof dribble camera', () => {
  const roofBall = (horizontalM: number, verticalM = 1.4) => ({
    x: horizontalM * 100 * U,
    y: baseline.car.y + verticalM * 100 * U,
    z: 0,
  })
  it('looks down, raises the camera and shortens the arm over the roof', () => {
    const p = solve({ ball: roofBall(0.04) }).pose
    expect(p.pitch / DEG).toBeCloseTo(-66, 8)
    expect(p.height).toBeGreaterThan(400 * U)
    expect(p.distance).toBeLessThan(160 * U)
  })
  it('keeps a neutral pitch for nearby but off-centre dribbles', () => {
    expect(solve({ ball: roofBall(0.6) }).pose.pitch).toBeCloseTo(-3 * DEG, 10)
    expect(empiricalRoofWeights(0.196, 1.4, 0.17).roof).toBeCloseTo(0.5, 10)
  })
  it('does not confuse a high relative ball with close-ball framing', () => {
    expect(empiricalRoofWeights(0, 5, 0.17).roof).toBe(0)
    expect(empiricalRoofWeights(0, 1.4, 5).roof).toBe(1)
    expect(empiricalRoofWeights(0, -1.4, 0.17).roof).toBe(0)
    expect(solve({ ball: roofBall(0.04, 5) }).pose.pitch).toBeGreaterThan(0)
  })
  it('preserves close-ball framing at different world altitudes', () => {
    const ground = solve({ ball: roofBall(0.04) }).pose
    for (const altitude of [500, 1000, 1800]) {
      const shift = altitude * U
      const ball = roofBall(0.04)
      const air = solve({
        car: {
          ...baseline.car,
          y: baseline.car.y + shift,
        },
        ball: { ...ball, y: ball.y + shift },
      }).pose
      expect(air.pitch).toBeCloseTo(ground.pitch, 10)
      expect(air.distance).toBeCloseTo(ground.distance, 10)
      expect(air.height).toBeCloseTo(ground.height, 10)
    }
  })
  it('keeps a neutral pitch for an off-centre nearby airborne ball', () => {
    const shift = 1000 * U
    const ball = roofBall(0.6)
    const air = solve({
      car: {
        ...baseline.car,
        y: baseline.car.y + shift,
      },
      ball: { ...ball, y: ball.y + shift },
    }).pose
    expect(air.pitch).toBeCloseTo(-3 * DEG, 10)
  })
  it('continues tracking through a centred ball crossing', () => {
    const previousTracking = solve().tracking
    const a = solve({ ball: roofBall(0.04), previousTracking }).tracking
    const b = solve({ ball: roofBall(-0.04), previousTracking: a }).tracking
    expect(a.yawLocked).toBe(false)
    expect(b.yawLocked).toBe(false)
    expect(b.yaw).not.toBe(a.yaw)
  })
  it('smooths entry and exit without snapping and returns to base settings', () => {
    const initial = solve().tracking
    let state = solve({ ball: roofBall(0), previousTracking: initial }).tracking
    expect(state.pitchOffset).toBeLessThan(0)
    expect(state.pitchOffset).toBeGreaterThan(-15 * DEG)
    for (let i = 0; i < 180; i++)
      state = solve({ ball: roofBall(0), previousTracking: state }).tracking
    expect(state.pitchOffset / DEG).toBeCloseTo(-63, 3)
    const exit = solve({ previousTracking: state }).tracking
    expect(exit.pitchOffset).toBeGreaterThan(state.pitchOffset)
    expect(exit.pitchOffset).toBeLessThan(-45 * DEG)
    for (let i = 0; i < 600; i++) state = solve({ previousTracking: state }).tracking
    expect(state.pitchOffset).toBeCloseTo(0, 5)
  })
  it('preserves custom camera offsets and scale in roof mode', () => {
    const ball = roofBall(0)
    const p = solve({ ball }).pose
    const custom = solve({
      ball,
      height: 125 * U,
      distance: 300 * U,
      angleDeg: -8,
    }).pose
    expect(custom.height - p.height).toBeCloseTo(
      (25 + 300 * Math.sin(8 * DEG) - 270 * Math.sin(3 * DEG)) * U,
      10,
    )
    expect(custom.distance - p.distance).toBeCloseTo(
      (300 * Math.cos(8 * DEG) - 270 * Math.cos(3 * DEG)) * U,
      10,
    )
    expect(custom.pitch - p.pitch).toBeCloseTo(-5 * DEG, 10)
    const scaled = solve({
      ball: {
        x: ball.x * 2,
        y: ball.y * 2,
        z: ball.z * 2,
      },
      car: { x: 0, y: baseline.car.y * 2, z: 0 },
      uuToScene: U * 2,
      height: baseline.height * 2,
      distance: baseline.distance * 2,
    }).pose
    expect(scaled.height).toBeCloseTo(p.height * 2, 10)
    expect(scaled.distance).toBeCloseTo(p.distance * 2, 10)
  })
})

describe('V4 calibration contracts', () => {
  it('removes the speed arm at maximum tightness without changing yaw', () => {
    const a = solve({ stiffness: 1 }).pose
    const b = solve({ stiffness: 1, velocity: { x: 0, y: 0, z: 2300 * U } }).pose
    expect(b.distance).toBeCloseTo(a.distance, 10)
    expect(b.yaw).toBe(a.yaw)
  })
  it('raises the neutral camera with ball elevation before pitch changes', () => {
    const a = solve().pose
    const b = solve({
      ball: {
        x: 0,
        y: baseline.car.y + 250 * U,
        z: 1000 * U,
      },
    }).pose
    expect(b.height).toBeGreaterThan(a.height)
    expect(b.pitch).toBeCloseTo(a.pitch, 10)
  })
  it('keeps the same vertical FOV across viewport sizes', () => {
    for (const aspect of [1, 4 / 3, 21 / 9]) {
      const p = solve({ aspect }).pose
      expect(horizontalToVerticalFov(p.horizontalFov, aspect)).toBeCloseTo(
        horizontalToVerticalFov(110, 16 / 9),
        10,
      )
    }
  })
})

// V6: a sub-millimetre separation is still a usable direction.
describe('V6 proximity and yaw edge cases', () => {
  it('tracks a nonzero direction even below the previous 0.1 uu lock', () => {
    const prior = solve().tracking
    const next = solve({
      ball: {
        x: 0.05 * U,
        y: baseline.car.y + 140 * U,
        z: 0,
      },
      previousTracking: prior,
    }).tracking
    expect(next.yawLocked).toBe(false)
    expect(next.yaw).toBeGreaterThan(prior.yaw)
  })
  it('suppresses upward pitch for a close ball beyond the old vertical band', () => {
    const p = solve({ ball: { x: 50 * U, y: baseline.car.y + 230 * U, z: 0 } }).pose
    expect(p.pitch / DEG).toBeLessThan(35)
  })
})
