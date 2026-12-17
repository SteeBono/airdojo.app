import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareHeaps } from './analyze-heap.mjs'

function fixture(leak, weak = false, shortcut = false) {
  const strings = ['', '(root)', 'Window', 'Detached HTMLCanvasElement', 'retainer', 'canvas']
  return {
    snapshot: {
      meta: {
        node_fields: ['type', 'name', 'id', 'self_size', 'edge_count', 'detachedness'],
        node_types: [
          ['synthetic', 'object', 'native'],
          'string',
          'number',
          'number',
          'number',
          'number',
        ],
        edge_fields: ['type', 'name_or_index', 'to_node'],
        edge_types: [['property', 'weak', 'shortcut'], 'string_or_number', 'node'],
      },
    },
    nodes: [0, 1, 1, 0, 1, 0, 1, 2, 3, 10, Number(leak), 1, ...(leak ? [2, 3, 5, 50, 0, 2] : [])],
    edges: [0, 4, 6, ...(leak ? [weak ? 1 : shortcut ? 2 : 0, 5, 12] : [])],
    strings,
  }
}

test('identifies detached node and strong retaining path', () => {
  const report = compareHeaps(fixture(false), fixture(true))
  assert.equal(report.final.detached, 1)
  assert.equal(report.newDetached, 1)
  assert.equal(report.detachedGrowth[0].deltaSelfBytes, 50)
  assert.equal(report.examples[0].path[1].edge, 'property: canvas')
})

test('excludes weak and shortcut edges', () => {
  for (const [weak, shortcut] of [
    [true, false],
    [false, true],
  ]) {
    const report = compareHeaps(fixture(false), fixture(true, weak, shortcut))
    assert.equal(report.newDetached, 1)
    assert.equal(report.reachableNewDetached, 0)
    assert.equal(report.examples.length, 0)
  }
})

test('existing detached IDs are not reported as new', () => {
  const report = compareHeaps(fixture(true), fixture(true))
  assert.equal(report.newDetached, 0)
  assert.equal(report.detachedGrowth.length, 0)
})

test('rejects invalid edge counts', () => {
  const broken = fixture(true)
  broken.edges.pop()
  assert.throws(() => compareHeaps(fixture(false), broken), /Invalid heap graph/)
})
