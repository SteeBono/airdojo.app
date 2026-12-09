// @vitest-environment node
//
// Same reason as freeFall.goldenFixture.test.ts: this file loads the real
// WASM module, which breaks under jsdom's fake browser globals (see that
// file's own comment for the full explanation).
import { describe, it } from 'vitest'
import brakingScenario from './__scenarios__/braking.json'
import boostAccelerationScenario from './__scenarios__/boost-acceleration.json'
import fullThrottleScenario from './__scenarios__/full-throttle-acceleration.json'
import powerslideScenario from './__scenarios__/powerslide.json'
import restingOnFloorScenario from './__scenarios__/resting-on-floor.json'
import reverseAccelerationScenario from './__scenarios__/reverse-acceleration.json'
import steeringAtSpeedScenario from './__scenarios__/steering-at-speed.json'
import supersonicTransitionScenario from './__scenarios__/supersonic-transition.json'
import brakingFixture from './__fixtures__/braking.json'
import boostAccelerationFixture from './__fixtures__/boost-acceleration.json'
import fullThrottleFixture from './__fixtures__/full-throttle-acceleration.json'
import powerslideFixture from './__fixtures__/powerslide.json'
import restingOnFloorFixture from './__fixtures__/resting-on-floor.json'
import reverseAccelerationFixture from './__fixtures__/reverse-acceleration.json'
import steeringAtSpeedFixture from './__fixtures__/steering-at-speed.json'
import supersonicTransitionFixture from './__fixtures__/supersonic-transition.json'
import { runScenarioAgainstFixture, type Fixture, type Scenario } from './scenarioFixtureUtils'

describe('golden fixtures: ground physics', () => {
  it('resting-on-floor: settles onto all 4 wheels without sinking or floating', async () => {
    await runScenarioAgainstFixture(
      restingOnFloorScenario as Scenario,
      restingOnFloorFixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.02 },
    )
  })

  it('full-throttle-acceleration: forward speed rises following the drive-torque curve', async () => {
    await runScenarioAgainstFixture(
      fullThrottleScenario as Scenario,
      fullThrottleFixture as Fixture,
      {
        position: 0.5,
        velocity: 0.5,
        angleRad: 0.01,
      },
    )
  })

  it('reverse-acceleration: mirrors full-throttle-acceleration in the opposite direction', async () => {
    await runScenarioAgainstFixture(
      reverseAccelerationScenario as Scenario,
      reverseAccelerationFixture as Fixture,
      { position: 0.5, velocity: 0.5, angleRad: 0.01 },
    )
  })

  it('braking: full-brake deceleration when throttle opposes current velocity', async () => {
    await runScenarioAgainstFixture(brakingScenario as Scenario, brakingFixture as Fixture, {
      position: 0.3,
      velocity: 0.3,
      angleRad: 0.01,
    })
  })

  it('steering-at-speed: yaw changes per the speed-sensitive steering curve, velocity reprojects onto the new heading', async () => {
    await runScenarioAgainstFixture(
      steeringAtSpeedScenario as Scenario,
      steeringAtSpeedFixture as Fixture,
      { position: 0.5, velocity: 0.5, angleRad: 0.05 },
    )
  })

  it('powerslide: handbrake-held steering shows a distinct drift signature vs. plain steering', async () => {
    await runScenarioAgainstFixture(powerslideScenario as Scenario, powerslideFixture as Fixture, {
      position: 0.5,
      velocity: 0.5,
      angleRad: 0.05,
    })
  })

  it('boost-acceleration: boost adds thrust beyond throttle alone, and depletes at BOOST_USED_PER_SECOND', async () => {
    await runScenarioAgainstFixture(
      boostAccelerationScenario as Scenario,
      boostAccelerationFixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.01 },
    )
  })

  it('supersonic-transition: isSupersonic hysteresis — flips true at 2200uu/s, stays true through the 2100-2200uu/s band for up to 1s', async () => {
    await runScenarioAgainstFixture(
      supersonicTransitionScenario as Scenario,
      supersonicTransitionFixture as Fixture,
      { position: 1.0, velocity: 1.0, angleRad: 0.01 },
    )
  })
})
