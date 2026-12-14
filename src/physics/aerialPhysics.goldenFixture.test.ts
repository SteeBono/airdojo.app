// @vitest-environment node
//
// Same reason as freeFall/groundPhysics.goldenFixture.test.ts: this file loads
// the real WASM module, which breaks under jsdom's fake browser globals.
import { describe, it } from 'vitest'
import boostAtOrientationScenario from './__scenarios__/boost-at-orientation.json'
import combinedPitchRollScenario from './__scenarios__/combined-pitch-roll.json'
import combinedPitchYawRollScenario from './__scenarios__/combined-pitch-yaw-roll.json'
import combinedYawRollScenario from './__scenarios__/combined-yaw-roll.json'
import directionalAirRollLeftScenario from './__scenarios__/directional-air-roll-left.json'
import directionalAirRollRightScenario from './__scenarios__/directional-air-roll-right.json'
import fullPitchInputScenario from './__scenarios__/full-pitch-input.json'
import fullRollInputScenario from './__scenarios__/full-roll-input.json'
import fullYawInputScenario from './__scenarios__/full-yaw-input.json'
import releaseRotationalInputScenario from './__scenarios__/release-rotational-input.json'
import boostAtOrientationFixture from './__fixtures__/boost-at-orientation.json'
import combinedPitchRollFixture from './__fixtures__/combined-pitch-roll.json'
import combinedPitchYawRollFixture from './__fixtures__/combined-pitch-yaw-roll.json'
import combinedYawRollFixture from './__fixtures__/combined-yaw-roll.json'
import directionalAirRollLeftFixture from './__fixtures__/directional-air-roll-left.json'
import directionalAirRollRightFixture from './__fixtures__/directional-air-roll-right.json'
import fullPitchInputFixture from './__fixtures__/full-pitch-input.json'
import fullRollInputFixture from './__fixtures__/full-roll-input.json'
import fullYawInputFixture from './__fixtures__/full-yaw-input.json'
import releaseRotationalInputFixture from './__fixtures__/release-rotational-input.json'
import { runScenarioAgainstFixture, type Fixture, type Scenario } from './scenarioFixtureUtils'

describe('golden fixtures: aerial physics', () => {
  it('full-pitch-input: pitch torque + damping-at-deflection (AERIAL_PHYSICS.md §1)', async () => {
    await runScenarioAgainstFixture(
      fullPitchInputScenario as Scenario,
      fullPitchInputFixture as Fixture,
      { position: 0.1, velocity: 0.1, angleRad: 0.02 },
    )
  })

  it('full-yaw-input: yaw torque + damping-at-deflection', async () => {
    await runScenarioAgainstFixture(
      fullYawInputScenario as Scenario,
      fullYawInputFixture as Fixture,
      {
        position: 0.1,
        velocity: 0.1,
        angleRad: 0.02,
      },
    )
  })

  it('full-roll-input: roll torque — damping never disables, unlike pitch/yaw', async () => {
    await runScenarioAgainstFixture(
      fullRollInputScenario as Scenario,
      fullRollInputFixture as Fixture,
      {
        position: 0.1,
        velocity: 0.1,
        angleRad: 0.02,
      },
    )
  })

  it('directional-air-roll-left: roll + yaw combined, roll sign negative', async () => {
    await runScenarioAgainstFixture(
      directionalAirRollLeftScenario as Scenario,
      directionalAirRollLeftFixture as Fixture,
      { position: 0.1, velocity: 0.1, angleRad: 0.02 },
    )
  })

  it('directional-air-roll-right: roll + yaw combined, roll sign positive (mirror of left)', async () => {
    await runScenarioAgainstFixture(
      directionalAirRollRightScenario as Scenario,
      directionalAirRollRightFixture as Fixture,
      { position: 0.1, velocity: 0.1, angleRad: 0.02 },
    )
  })

  it('combined-pitch-roll: both axes torqued simultaneously', async () => {
    await runScenarioAgainstFixture(
      combinedPitchRollScenario as Scenario,
      combinedPitchRollFixture as Fixture,
      { position: 0.1, velocity: 0.1, angleRad: 0.02 },
    )
  })

  it('combined-yaw-roll: both axes torqued simultaneously', async () => {
    await runScenarioAgainstFixture(
      combinedYawRollScenario as Scenario,
      combinedYawRollFixture as Fixture,
      {
        position: 0.1,
        velocity: 0.1,
        angleRad: 0.02,
      },
    )
  })

  it('combined-pitch-yaw-roll: all three axes — exercises the combined-magnitude angular-speed clamp (VEHICLE_PHYSICS.md §7)', async () => {
    await runScenarioAgainstFixture(
      combinedPitchYawRollScenario as Scenario,
      combinedPitchYawRollFixture as Fixture,
      { position: 0.1, velocity: 0.1, angleRad: 0.03 },
    )
  })

  it('release-rotational-input: damping decay after releasing pitch+roll mid-run', async () => {
    await runScenarioAgainstFixture(
      releaseRotationalInputScenario as Scenario,
      releaseRotationalInputFixture as Fixture,
      {
        position: 0.15,
        velocity: 0.15,
        angleRad: 0.03,
      },
    )
  })

  it('boost-at-orientation: boost thrusts along current (non-identity) forward, not world-forward (AERIAL_PHYSICS.md §3)', async () => {
    await runScenarioAgainstFixture(
      boostAtOrientationScenario as Scenario,
      boostAtOrientationFixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.01 },
    )
  })
})
