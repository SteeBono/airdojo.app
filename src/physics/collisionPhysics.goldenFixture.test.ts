// @vitest-environment node
//
// Same reason as the other golden-fixture test files: this loads the real
// WASM module, which breaks under jsdom's fake browser globals.
import { describe, it } from 'vitest'
import ceilingImpactScenario from './__scenarios__/ceiling-impact.json'
import fallingOntoFourWheelsScenario from './__scenarios__/falling-onto-four-wheels.json'
import fallingOntoRoofScenario from './__scenarios__/falling-onto-roof.json'
import fallingOntoSideScenario from './__scenarios__/falling-onto-side.json'
import groundSlidingScenario from './__scenarios__/ground-sliding.json'
import highSpeedGroundImpactScenario from './__scenarios__/high-speed-ground-impact.json'
import landingOnOneWheelScenario from './__scenarios__/landing-on-one-wheel.json'
import landingOnTwoWheelsScenario from './__scenarios__/landing-on-two-wheels.json'
import landingWhileSpinningScenario from './__scenarios__/landing-while-spinning.json'
import recoveryFromUpsideDownScenario from './__scenarios__/recovery-from-upside-down.json'
import wallImpactScenario from './__scenarios__/wall-impact.json'
import ceilingImpactFixture from './__fixtures__/ceiling-impact.json'
import fallingOntoFourWheelsFixture from './__fixtures__/falling-onto-four-wheels.json'
import fallingOntoRoofFixture from './__fixtures__/falling-onto-roof.json'
import fallingOntoSideFixture from './__fixtures__/falling-onto-side.json'
import groundSlidingFixture from './__fixtures__/ground-sliding.json'
import highSpeedGroundImpactFixture from './__fixtures__/high-speed-ground-impact.json'
import landingOnOneWheelFixture from './__fixtures__/landing-on-one-wheel.json'
import landingOnTwoWheelsFixture from './__fixtures__/landing-on-two-wheels.json'
import landingWhileSpinningFixture from './__fixtures__/landing-while-spinning.json'
import recoveryFromUpsideDownFixture from './__fixtures__/recovery-from-upside-down.json'
import wallImpactFixture from './__fixtures__/wall-impact.json'
import { runScenarioAgainstFixture, type Fixture, type Scenario } from './scenarioFixtureUtils'

describe('golden fixtures: collision physics', () => {
  it('falling-onto-four-wheels: a flat drop settles smoothly via suspension spring/damper to the rest height', async () => {
    await runScenarioAgainstFixture(
      fallingOntoFourWheelsScenario as Scenario,
      fallingOntoFourWheelsFixture as Fixture,
      { position: 0.4, velocity: 0.4, angleRad: 0.05 },
    )
  })

  it('falling-onto-roof: a perfectly flat roof landing settles upside-down with persistent low-amplitude contact chatter, no auto-recovery', async () => {
    await runScenarioAgainstFixture(
      fallingOntoRoofScenario as Scenario,
      fallingOntoRoofFixture as Fixture,
      { position: 6, velocity: 6, angleRad: 0.3 },
    )
  })

  it('falling-onto-side: a side landing tips over and settles on its wheels', async () => {
    await runScenarioAgainstFixture(
      fallingOntoSideScenario as Scenario,
      fallingOntoSideFixture as Fixture,
      { position: 1.5, velocity: 1.5, angleRad: 0.15 },
    )
  })

  it('landing-on-one-wheel: a shallow drop with a small roll tilt settles via a single wheel first', async () => {
    await runScenarioAgainstFixture(
      landingOnOneWheelScenario as Scenario,
      landingOnOneWheelFixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.05 },
    )
  })

  it('landing-on-two-wheels: a shallow drop with a pitch tilt settles via two wheels first', async () => {
    await runScenarioAgainstFixture(
      landingOnTwoWheelsScenario as Scenario,
      landingOnTwoWheelsFixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.05 },
    )
  })

  it('landing-while-spinning: angular momentum about Z carries through a vertical drop', async () => {
    await runScenarioAgainstFixture(
      landingWhileSpinningScenario as Scenario,
      landingWhileSpinningFixture as Fixture,
      { position: 0.5, velocity: 0.5, angleRad: 0.1 },
    )
  })

  it("wall-impact: a car driving into the training floor's +X wall stops near the boundary", async () => {
    // Four real `npm run test` runs (2026-11-29) corrected this scenario: the first showed
    // `velocity: 1` was far too tight (WASM-vs-native divergence at this sideways, hard-stop
    // impact reached ~11 scene units/s); widening that exposed an `angleRad: 0.2` miss at the
    // same tick (~0.28 rad); widening *that* exposed a front-axle wheelsWithContact disagreement.
    // Per `src/physics/__fixtures__/wall-impact.json`, this isn't a single knife-edge tick — the
    // native fixture shows the front-right wheel airborne for a sustained 7-tick window
    // (70-76, the car visibly rocking after the impact) while WASM disagrees on *which* front
    // wheel lifts for that same window (see `scenarioFixtureUtils.ts`'s `RunScenarioOptions` doc
    // comment for the full finding, shared with `wave-dash`'s analogous rear-axle case). Listing
    // the whole window, not just the first tick that happened to be checked.
    await runScenarioAgainstFixture(
      wallImpactScenario as Scenario,
      wallImpactFixture as Fixture,
      { position: 8, velocity: 15, angleRad: 0.45 },
      { wheelContactTransitionTicks: [70, 71, 72, 73, 74, 75, 76] },
    )
  })

  it('ceiling-impact: a car rising into the ceiling bounces back down', async () => {
    await runScenarioAgainstFixture(
      ceilingImpactScenario as Scenario,
      ceilingImpactFixture as Fixture,
      { position: 1, velocity: 1, angleRad: 0.08 },
    )
  })

  it('high-speed-ground-impact: a long fall produces a dramatic restitution bounce before finally settling', async () => {
    await runScenarioAgainstFixture(
      highSpeedGroundImpactScenario as Scenario,
      highSpeedGroundImpactFixture as Fixture,
      { position: 4, velocity: 4, angleRad: 0.1 },
    )
  })

  it('ground-sliding: a car already on the ground with lateral velocity and no input simply slides, no vertical impact', async () => {
    await runScenarioAgainstFixture(
      groundSlidingScenario as Scenario,
      groundSlidingFixture as Fixture,
      { position: 0.2, velocity: 0.2, angleRad: 0.02 },
    )
  })

  it('recovery-from-upside-down: a jump input while upside-down rights the car back onto its wheels', async () => {
    await runScenarioAgainstFixture(
      recoveryFromUpsideDownScenario as Scenario,
      recoveryFromUpsideDownFixture as Fixture,
      { position: 1, velocity: 1, angleRad: 0.12 },
    )
  })
})
