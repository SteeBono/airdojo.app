import assert from 'node:assert/strict'
import test from 'node:test'
import { BenchmarkGpuTimer } from '../src/diagnostics/benchmarkGpuTimer.ts'

function mockGl({ supported = true } = {}) {
  const queries = new Set()
  let current = null
  let disjoint = false
  let ready = false
  const gl = {
    QUERY_RESULT_AVAILABLE: 1,
    QUERY_RESULT: 2,
    CURRENT_QUERY: 3,
    getExtension: () => (supported ? { TIME_ELAPSED_EXT: 4, GPU_DISJOINT_EXT: 5 } : null),
    getParameter: () => disjoint,
    isContextLost: () => false,
    createQuery: () => {
      const q = {}
      queries.add(q)
      return q
    },
    beginQuery: (_, q) => {
      assert.equal(current, null)
      current = q
    },
    endQuery: () => {
      assert.ok(current)
      current = null
    },
    getQuery: () => current,
    getQueryParameter: (q, param) => {
      assert.ok(queries.has(q))
      if (param === gl.QUERY_RESULT_AVAILABLE) return ready
      assert.ok(ready, 'must not synchronously read a pending query')
      return 2_500_000
    },
    deleteQuery: (q) => {
      queries.delete(q)
    },
    queries,
    markReady: () => {
      ready = true
    },
    disjoin: () => {
      disjoint = true
    },
  }
  return gl
}

test('GPU timer reads results only when available and converts nanoseconds to ms', () => {
  const gl = mockGl()
  const timer = new BenchmarkGpuTimer(gl)
  const values = []
  const probe = { onGpu: (ms) => values.push(ms) }
  timer.begin(probe)
  timer.end()
  timer.begin(probe)
  timer.end()
  assert.deepEqual(values, [])
  gl.markReady()
  timer.begin(probe)
  timer.end()
  assert.deepEqual(values, [2.5, 2.5])
  timer.dispose()
  assert.equal(gl.queries.size, 0)
})

test('GPU timer rejects disjoint results and cleans pending queries', () => {
  const gl = mockGl()
  const timer = new BenchmarkGpuTimer(gl)
  const statuses = []
  const probe = {
    onGpu: () => assert.fail('disjoint sample'),
    onGpuStatus: (status) => statuses.push(status),
  }
  timer.begin(probe)
  timer.end()
  gl.markReady()
  gl.disjoin()
  timer.begin(probe)
  assert.ok(statuses.includes('disjoint'))
  assert.equal(gl.queries.size, 0)
})

test('GPU timer reports unsupported extension without manufacturing a sample', () => {
  const gl = mockGl({ supported: false })
  const timer = new BenchmarkGpuTimer(gl)
  const statuses = []
  timer.begin({
    onGpu: () => assert.fail('unsupported sample'),
    onGpuStatus: (status) => statuses.push(status),
  })
  assert.deepEqual(statuses, ['unsupported'])
  assert.equal(gl.queries.size, 0)
})

test('GPU timer bounds pending queries and prevents cross-run samples', () => {
  const gl = mockGl()
  const timer = new BenchmarkGpuTimer(gl)
  const statuses = []
  const probe = {
    onGpu: () => assert.fail('stale sample'),
    onGpuStatus: (status) => statuses.push(status),
  }
  for (let i = 0; i < 20; i++) {
    timer.begin(probe)
    timer.end()
  }
  assert.equal(gl.queries.size, 12)
  assert.ok(statuses.includes('dropped'))
  gl.markReady()
  const second = []
  timer.begin({ onGpu: (ms) => second.push(ms) })
  timer.end()
  assert.deepEqual(second, [])
  timer.dispose()
  assert.equal(gl.queries.size, 0)
})
