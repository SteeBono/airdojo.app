// @vitest-environment node
//
// Same reason as the other golden-fixture test files: this loads the real
// WASM module, which breaks under jsdom's fake browser globals.
import { describe, it } from 'vitest'
import backFlipScenario from './__scenarios__/back-flip.json'
import diagonalFlipScenario from './__scenarios__/diagonal-flip.json'
import dodgeAtHighSpeedScenario from './__scenarios__/dodge-at-high-speed.json'
import dodgeDeadzoneAtThresholdScenario from './__scenarios__/dodge-deadzone-at-threshold.json'
import dodgeDeadzoneBelowScenario from './__scenarios__/dodge-deadzone-below.json'
import doubleJumpScenario from './__scenarios__/double-jump.json'
import flipCancelEarlyScenario from './__scenarios__/flip-cancel-early.json'
import flipCancelLateScenario from './__scenarios__/flip-cancel-late.json'
import frontFlipScenario from './__scenarios__/front-flip.json'
import landingDuringFlipScenario from './__scenarios__/landing-during-flip.json'
import leftSideFlipScenario from './__scenarios__/left-side-flip.json'
import maxHeightJumpScenario from './__scenarios__/max-height-jump.json'
import rightSideFlipScenario from './__scenarios__/right-side-flip.json'
import shortJumpScenario from './__scenarios__/short-jump.json'
import staleSecondPressScenario from './__scenarios__/stale-second-press.json'
import backFlipFixture from './__fixtures__/back-flip.json'
import diagonalFlipFixture from './__fixtures__/diagonal-flip.json'
import dodgeAtHighSpeedFixture from './__fixtures__/dodge-at-high-speed.json'
import dodgeDeadzoneAtThresholdFixture from './__fixtures__/dodge-deadzone-at-threshold.json'
import dodgeDeadzoneBelowFixture from './__fixtures__/dodge-deadzone-below.json'
import doubleJumpFixture from './__fixtures__/double-jump.json'
import flipCancelEarlyFixture from './__fixtures__/flip-cancel-early.json'
import flipCancelLateFixture from './__fixtures__/flip-cancel-late.json'
import frontFlipFixture from './__fixtures__/front-flip.json'
import landingDuringFlipFixture from './__fixtures__/landing-during-flip.json'
import leftSideFlipFixture from './__fixtures__/left-side-flip.json'
import maxHeightJumpFixture from './__fixtures__/max-height-jump.json'
import rightSideFlipFixture from './__fixtures__/right-side-flip.json'
import shortJumpFixture from './__fixtures__/short-jump.json'
import staleSecondPressFixture from './__fixtures__/stale-second-press.json'
import { runScenarioAgainstFixture, type Fixture, type Scenario } from './scenarioFixtureUtils'

describe('golden fixtures: jump and dodge', () => {
  it('short-jump: JUMP_MIN_TIME forces continuation past a 1-tick press', async () => {
    await runScenarioAgainstFixture(shortJumpScenario as Scenario, shortJumpFixture as Fixture, {
      position: 0.15,
      velocity: 0.15,
      angleRad: 0.01,
    })
  })

  it('max-height-jump: held jump accumulates more impulse, naturally capped by JUMP_MAX_TIME', async () => {
    await runScenarioAgainstFixture(
      maxHeightJumpScenario as Scenario,
      maxHeightJumpFixture as Fixture,
      {
        position: 0.15,
        velocity: 0.15,
        angleRad: 0.01,
      },
    )
  })

  it('double-jump: neutral-stick second press is a plain vertical double jump, no flip', async () => {
    await runScenarioAgainstFixture(doubleJumpScenario as Scenario, doubleJumpFixture as Fixture, {
      position: 0.15,
      velocity: 0.15,
      angleRad: 0.01,
    })
  })

  it('front-flip: pitch-deflected second press triggers a forward dodge', async () => {
    await runScenarioAgainstFixture(frontFlipScenario as Scenario, frontFlipFixture as Fixture, {
      position: 0.2,
      velocity: 0.2,
      angleRad: 0.05,
    })
  })

  it('back-flip: opposite pitch sign triggers a backward dodge', async () => {
    await runScenarioAgainstFixture(backFlipScenario as Scenario, backFlipFixture as Fixture, {
      position: 0.2,
      velocity: 0.2,
      angleRad: 0.05,
    })
  })

  it('left-side-flip: yaw-deflected second press dodges left', async () => {
    await runScenarioAgainstFixture(
      leftSideFlipScenario as Scenario,
      leftSideFlipFixture as Fixture,
      {
        position: 0.2,
        velocity: 0.2,
        angleRad: 0.05,
      },
    )
  })

  it('right-side-flip: mirrors left-side-flip', async () => {
    await runScenarioAgainstFixture(
      rightSideFlipScenario as Scenario,
      rightSideFlipFixture as Fixture,
      {
        position: 0.2,
        velocity: 0.2,
        angleRad: 0.05,
      },
    )
  })

  it('diagonal-flip: combined pitch+yaw dodge direction', async () => {
    await runScenarioAgainstFixture(
      diagonalFlipScenario as Scenario,
      diagonalFlipFixture as Fixture,
      {
        position: 0.2,
        velocity: 0.2,
        angleRad: 0.05,
      },
    )
  })

  it('dodge-at-high-speed: forward dodge impulse scales with current forward speed', async () => {
    await runScenarioAgainstFixture(
      dodgeAtHighSpeedScenario as Scenario,
      dodgeAtHighSpeedFixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.05 },
    )
  })

  it('dodge-deadzone-below: combined input magnitude 0.4 (< 0.5) stays a plain double jump', async () => {
    await runScenarioAgainstFixture(
      dodgeDeadzoneBelowScenario as Scenario,
      dodgeDeadzoneBelowFixture as Fixture,
      {
        position: 0.15,
        velocity: 0.15,
        angleRad: 0.01,
      },
    )
  })

  it('dodge-deadzone-at-threshold: combined input magnitude exactly 0.5 (>=) triggers a dodge', async () => {
    await runScenarioAgainstFixture(
      dodgeDeadzoneAtThresholdScenario as Scenario,
      dodgeDeadzoneAtThresholdFixture as Fixture,
      { position: 0.2, velocity: 0.2, angleRad: 0.05 },
    )
  })

  it('flip-cancel-early: opposing pitch held during the flip torque window re-engages air control', async () => {
    await runScenarioAgainstFixture(
      flipCancelEarlyScenario as Scenario,
      flipCancelEarlyFixture as Fixture,
      { position: 0.2, velocity: 0.2, angleRad: 0.05 },
    )
  })

  it('flip-cancel-late: opposing pitch held after the flip torque window has no cancelling effect', async () => {
    await runScenarioAgainstFixture(
      flipCancelLateScenario as Scenario,
      flipCancelLateFixture as Fixture,
      {
        position: 0.2,
        velocity: 0.2,
        angleRad: 0.05,
      },
    )
  })

  it('landing-during-flip: 2-of-4 wheel contact during a flip does not count as grounded, isFlipping stays true', async () => {
    await runScenarioAgainstFixture(
      landingDuringFlipScenario as Scenario,
      landingDuringFlipFixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.05 },
    )
  })

  it('stale-second-press: a press beyond DOUBLEJUMP_MAX_DELAY (1.25s) is silently ignored', async () => {
    await runScenarioAgainstFixture(
      staleSecondPressScenario as Scenario,
      staleSecondPressFixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.02 },
    )
  })
})
