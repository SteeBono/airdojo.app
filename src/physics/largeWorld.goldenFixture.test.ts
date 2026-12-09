// @vitest-environment node
//
// Same reason as the other golden-fixture test files: this loads the real
// WASM module, which breaks under jsdom's fake browser globals (see
// freeFall.goldenFixture.test.ts's identical comment for the full explanation).
import { describe, it } from 'vitest'
import driving25000Scenario from './__scenarios__/large-world-driving-x25000.json'
import heightExceedingCeilingScenario from './__scenarios__/large-world-height-exceeding-ceiling.json'
import triangleMesh25000Scenario from './__scenarios__/large-world-triangle-mesh-x25000.json'
import x0Scenario from './__scenarios__/large-world-x0.json'
import x10000Scenario from './__scenarios__/large-world-x10000.json'
import x25000Scenario from './__scenarios__/large-world-x25000.json'
import x4096Scenario from './__scenarios__/large-world-x4096.json'
import x50000Scenario from './__scenarios__/large-world-x50000.json'
import yNegativeScenario from './__scenarios__/large-world-y-negative.json'
import yPositiveScenario from './__scenarios__/large-world-y-positive.json'
import driving25000Fixture from './__fixtures__/large-world-driving-x25000.json'
import heightExceedingCeilingFixture from './__fixtures__/large-world-height-exceeding-ceiling.json'
import triangleMesh25000Fixture from './__fixtures__/large-world-triangle-mesh-x25000.json'
import x0Fixture from './__fixtures__/large-world-x0.json'
import x10000Fixture from './__fixtures__/large-world-x10000.json'
import x25000Fixture from './__fixtures__/large-world-x25000.json'
import x4096Fixture from './__fixtures__/large-world-x4096.json'
import x50000Fixture from './__fixtures__/large-world-x50000.json'
import yNegativeFixture from './__fixtures__/large-world-y-negative.json'
import yPositiveFixture from './__fixtures__/large-world-y-positive.json'
import {
  runScenarioAgainstFixtureWithGeometry,
  type Fixture,
  type ScenarioWithGeometry,
} from './scenarioFixtureUtils'

describe('Extended Native Arena Support golden fixtures: large-world resting scenarios', () => {
  it('large-world-x0: the new WorldBoundsConfig mechanism itself, at the origin', async () => {
    await runScenarioAgainstFixtureWithGeometry(
      x0Scenario as ScenarioWithGeometry,
      x0Fixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.02 },
    )
  })

  it('large-world-x4096: no worldBounds override at all — pure default-arena regression check at the historical wall extent', async () => {
    await runScenarioAgainstFixtureWithGeometry(
      x4096Scenario as ScenarioWithGeometry,
      x4096Fixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.02 },
    )
  })

  it('large-world-x10000: car settles on a static box platform well beyond standard stadium dimensions', async () => {
    await runScenarioAgainstFixtureWithGeometry(
      x10000Scenario as ScenarioWithGeometry,
      x10000Fixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.02 },
    )
  })

  it('large-world-x25000: same, at X=25,000uu', async () => {
    await runScenarioAgainstFixtureWithGeometry(
      x25000Scenario as ScenarioWithGeometry,
      x25000Fixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.02 },
    )
  })

  it('large-world-x50000: same, at X=50,000uu', async () => {
    await runScenarioAgainstFixtureWithGeometry(
      x50000Scenario as ScenarioWithGeometry,
      x50000Fixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.02 },
    )
  })

  it('large-world-y-positive: same, at Y=+20,000uu', async () => {
    await runScenarioAgainstFixtureWithGeometry(
      yPositiveScenario as ScenarioWithGeometry,
      yPositiveFixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.02 },
    )
  })

  it('large-world-y-negative: same, at Y=-20,000uu', async () => {
    await runScenarioAgainstFixtureWithGeometry(
      yNegativeScenario as ScenarioWithGeometry,
      yNegativeFixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.02 },
    )
  })

  it('large-world-height-exceeding-ceiling: car settles on a platform well above the original 2048uu ceiling', async () => {
    await runScenarioAgainstFixtureWithGeometry(
      heightExceedingCeilingScenario as ScenarioWithGeometry,
      heightExceedingCeilingFixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.02 },
    )
  })

  it('large-world-triangle-mesh-x25000: car settles on a triangle-mesh platform (not a box) at X=25,000uu', async () => {
    await runScenarioAgainstFixtureWithGeometry(
      triangleMesh25000Scenario as ScenarioWithGeometry,
      triangleMesh25000Fixture as Fixture,
      { position: 0.3, velocity: 0.3, angleRad: 0.02 },
    )
  })

  it('large-world-driving-x25000: active throttle+steer input produces matching motion at X=25,000uu, on the default floor', async () => {
    await runScenarioAgainstFixtureWithGeometry(
      driving25000Scenario as ScenarioWithGeometry,
      driving25000Fixture as Fixture,
      { position: 0.5, velocity: 0.5, angleRad: 0.05 },
    )
  })
})
