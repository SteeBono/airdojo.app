import assert from 'node:assert/strict'
import test from 'node:test'
import { summarizeFrames } from './metrics.ts'

const frames = (times) =>
  times.map((timestamp, i) => ({
    timestamp,
    dpr: i ? 0.75 : 1,
    width: 960,
    height: 540,
    drawCalls: 10,
    triangles: 1000,
    geometries: 20,
    textures: 4,
    allPasses: true,
  }))

test('constant frame rate', () => {
  const result = summarizeFrames(frames([0, 20, 40, 60]))
  assert.equal(result.averageFps, 50)
  assert.equal(result.onePercentLowFps, 50)
  assert.equal(result.p99FrameMs, 20)
  assert.equal(result.meanDrawCalls, 10)
  assert.deepEqual(result.dpr, { min: 0.75, max: 1, final: 0.75 })
})

test('slow frame and nearest-rank percentiles', () => {
  const times = Array.from({ length: 101 }, (_, i) => i * 10 + (i === 100 ? 90 : 0))
  const result = summarizeFrames(frames(times))
  assert.equal(result.p95FrameMs, 10)
  assert.equal(result.p99FrameMs, 10)
  assert.equal(result.onePercentLowFps, 10)
  assert.equal(result.maxFrameMs, 100)
  assert.equal(result.minInstantaneousFps, 10)
  assert.equal(result.averageFps, 100000 / 1090)
})

test('counter scope and invalid input', () => {
  const samples = frames([0, 20])
  samples[1].allPasses = false
  assert.equal(summarizeFrames(samples).counterScope, 'last-render')
  assert.throws(() => summarizeFrames(frames([0])), /two/)
  assert.throws(() => summarizeFrames(frames([0, 0])), /increasing/)
  assert.throws(() => summarizeFrames(frames([0, NaN])), /increasing/)
})
