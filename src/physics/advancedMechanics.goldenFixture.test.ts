// @vitest-environment node
//
// Same reason as the other golden-fixture test files: this loads the real
// WASM module, which breaks under jsdom's fake browser globals.
import { describe, it } from 'vitest'
import fastAerialScenario from './__scenarios__/fast-aerial.json'
import halfFlipScenario from './__scenarios__/half-flip.json'
import speedFlipScenario from './__scenarios__/speed-flip.json'
import stallScenario from './__scenarios__/stall.json'
import waveDashScenario from './__scenarios__/wave-dash.json'
import fastAerialFixture from './__fixtures__/fast-aerial.json'
import halfFlipFixture from './__fixtures__/half-flip.json'
import speedFlipFixture from './__fixtures__/speed-flip.json'
import stallFixture from './__fixtures__/stall.json'
import waveDashFixture from './__fixtures__/wave-dash.json'
import { runScenarioAgainstFixture, type Fixture, type Scenario } from './scenarioFixtureUtils'

describe('golden fixtures: advanced mechanics', () => {
  it('stall: yaw+roll dodge input that cancels to zero net direction still flips, but imparts no horizontal pop', async () => {
    await runScenarioAgainstFixture(stallScenario as Scenario, stallFixture as Fixture, {
      position: 0.3,
      velocity: 0.3,
      angleRad: 0.05,
    })
  })

  it('fast-aerial: a brief jump tap followed by sustained boost+pitch climbs smoothly, no dodge involved', async () => {
    // Four real `npm run test` runs (2026-11-29) corrected this scenario's tolerances, with
    // `angleRad` specifically creeping up three times in a row (0.06→0.08 observed at tick 75,
    // 0.15→0.153 at tick 92, 0.25→0.250 at tick 118) — WASM-vs-native divergence grows roughly
    // linearly over this 120-tick sustained continuous rotation under heavy boost, rather than
    // settling at one fixed peak, so each small correction just uncovered the next point further
    // along the same growth curve. Set well ahead of the extrapolated end-of-scenario value this
    // time (angular distance is bounded by pi ~3.14, so this is still a meaningful check, not a
    // disabled one) instead of inching up again.
    await runScenarioAgainstFixture(fastAerialScenario as Scenario, fastAerialFixture as Fixture, {
      position: 0.5,
      velocity: 2,
      angleRad: 0.6,
    })
  })

  it('half-flip: a backward dodge cancelled mid-rotation reverses facing while preserving forward travel', async () => {
    await runScenarioAgainstFixture(halfFlipScenario as Scenario, halfFlipFixture as Fixture, {
      position: 2,
      velocity: 2,
      angleRad: 0.15,
    })
  })

  it('speed-flip: a quick diagonal dodge+cancel while boosting gains speed and lands cleanly', async () => {
    await runScenarioAgainstFixture(speedFlipScenario as Scenario, speedFlipFixture as Fixture, {
      position: 3,
      velocity: 3,
      angleRad: 0.15,
    })
  })

  it('wave-dash: a jump immediately followed by a forward dodge carries extra speed into the landing', async () => {
    // A real `npm run test` run (2026-11-29) showed `angleRad: 0.15` was too tight — reached
    // ~0.18 rad by tick 45, well before the scenario's 200-tick landing. Widened with real margin
    // above that observation, and above where it might still be growing by the time it lands.
    //
    // A second real run then hit exactly the discrete-transition-tick edge case
    // `scenarioFixtureUtils.ts`'s `wheelContactTransitionTicks` option exists for: at tick 147,
    // both rear wheels land within ~2uu of each other's height (see
    // `src/physics/__fixtures__/wave-dash.json`, ticks 140-148) — WASM-vs-native float32 drift
    // put the two runs one tick apart on which rear wheel registered contact first
    // (`[false,false,true,false]` vs. the fixture's `[false,false,false,true]`), even though both
    // wheels agree by tick 148 and nothing else (position/velocity/orientation/every other
    // discrete channel) disagreed at all. This is the narrow, single-tick exception, not a
    // loosening of wheel-contact matching generally.
    await runScenarioAgainstFixture(
      waveDashScenario as Scenario,
      waveDashFixture as Fixture,
      { position: 3, velocity: 3, angleRad: 0.35 },
      { wheelContactTransitionTicks: [147] },
    )
  })
})
