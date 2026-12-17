import assert from 'node:assert/strict'
import test from 'node:test'
import { summarizeDurations, summarizeMemory } from './phase2Metrics.ts'
import { DRIVING_SCRIPT } from './phase2Input.ts'

const sample = (cycle, jsHeapBytes, garbageCollected = true) => ({
  cycle,
  jsHeapBytes,
  garbageCollected,
})

test('duration summaries use nearest-rank percentiles and ignore invalid values', () => {
  assert.equal(summarizeDurations([]), null)
  assert.deepEqual(summarizeDurations([3, 0, 1, NaN, -1]), {
    count: 3,
    totalMs: 4,
    meanMs: 4 / 3,
    p50Ms: 1,
    p95Ms: 3,
    p99Ms: 3,
    maxMs: 3,
  })
})

test('memory growth and late plateau remain distinct', () => {
  const points = [100, 120, 140, 150, 150, 150, 150, 150].map((n, i) => sample(i, n))
  const result = summarizeMemory(points)
  assert.equal(result.deltaBytes, 50)
  assert.equal(result.tailDeltaBytes, 0)
  assert.equal(result.tailSlopeBytesPerCycle, 0)
  assert.ok(result.slopeBytesPerCycle > 0)
})

test('linear memory growth and missing GC samples', () => {
  assert.equal(summarizeMemory([sample(0, null), sample(1, 200, false)]), null)
  const result = summarizeMemory([
    sample(0, 100),
    sample(1, 999, false),
    sample(2, 120),
    sample(3, 130),
  ])
  assert.equal(result.validSamples, 3)
  assert.equal(result.slopeBytesPerCycle, 10)
  assert.equal(result.tailSlopeBytesPerCycle, 10)
})

test('virtual standard gamepad program is ordered, neutral at both ends, and uses valid inputs', () => {
  let previous = 0
  for (const segment of DRIVING_SCRIPT) {
    assert.ok(segment.untilMs > previous)
    assert.equal(segment.axes.length, 4)
    assert.ok(segment.axes.every((axis) => axis >= -1 && axis <= 1))
    assert.ok(
      segment.buttons.every((button) => Number.isInteger(button) && button >= 0 && button < 17),
    )
    previous = segment.untilMs
  }
  assert.equal(previous, 20_000)
  assert.deepEqual(DRIVING_SCRIPT[0].buttons, [])
  assert.deepEqual(DRIVING_SCRIPT.at(-1).buttons, [])
})
