// Chromium .heapsnapshot comparison. Object IDs are only comparable in the same isolate.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

function graph(snapshot) {
  const {
    node_fields: nf,
    node_types: nt,
    edge_fields: ef,
    edge_types: et,
  } = snapshot.snapshot.meta
  const { nodes, edges, strings } = snapshot
  const ni = Object.fromEntries(nf.map((field, i) => [field, i]))
  const ei = Object.fromEntries(ef.map((field, i) => [field, i]))
  for (const field of ['type', 'name', 'id', 'self_size', 'edge_count']) {
    if (!(field in ni)) throw new Error(`Missing node field ${field}`)
  }
  for (const field of ['type', 'name_or_index', 'to_node']) {
    if (!(field in ei)) throw new Error(`Missing edge field ${field}`)
  }
  const n = nodes.length / nf.length
  if (!Number.isInteger(n) || !n || edges.length % ef.length) throw new Error('Invalid heap graph')
  const starts = new Uint32Array(n + 1)
  const nodeValue = (i, field) => nodes[i * nf.length + ni[field]]
  const nodeType = (i) => nt[ni.type][nodeValue(i, 'type')]
  const nodeName = (i) => strings[nodeValue(i, 'name')]
  const isDetached = (i) =>
    (ni.detachedness !== undefined && nodeValue(i, 'detachedness') === 2) ||
    (['native', 'object'].includes(nodeType(i)) && /^Detached(?:\s|$)/.test(nodeName(i)))
  for (let i = 0; i < n; i++) starts[i + 1] = starts[i] + nodeValue(i, 'edge_count') * ef.length
  if (starts[n] !== edges.length) throw new Error('Heap edge count mismatch')
  return {
    n,
    starts,
    edges,
    strings,
    nf,
    ef,
    ei,
    ni,
    et,
    nodeValue,
    nodeType,
    nodeName,
    isDetached,
  }
}

function summarize(g) {
  const classes = new Map()
  const ids = new Set()
  let detached = 0
  let detachedSelfBytes = 0
  for (let i = 0; i < g.n; i++) {
    ids.add(g.nodeValue(i, 'id'))
    const type = g.nodeType(i)
    const name = g.nodeName(i)
    const isDetached = g.isDetached(i)
    if (isDetached) {
      detached++
      detachedSelfBytes += g.nodeValue(i, 'self_size')
    }
    // Do not include arbitrary heap string values in the report.
    if (!isDetached && !['object', 'native', 'closure', 'array'].includes(type)) continue
    const key = `${isDetached ? 'detached ' : ''}${type}: ${name}`
    const row = classes.get(key) ?? { count: 0, selfBytes: 0 }
    row.count++
    row.selfBytes += g.nodeValue(i, 'self_size')
    classes.set(key, row)
  }
  return {
    classes,
    ids,
    detached,
    detachedSelfBytes,
    nodeCount: g.n,
    detachednessField: g.ni.detachedness !== undefined,
  }
}

function compareClasses(before, after) {
  const deltas = []
  for (const [name, current] of after.classes) {
    const previous = before.classes.get(name) ?? { count: 0, selfBytes: 0 }
    const deltaCount = current.count - previous.count
    const deltaSelfBytes = current.selfBytes - previous.selfBytes
    if (deltaCount > 0)
      deltas.push({
        name,
        before: previous.count,
        after: current.count,
        deltaCount,
        deltaSelfBytes,
      })
  }
  return deltas
}

function rootPaths(g, beforeIds) {
  // Traverse from the snapshot root, excluding weak edges. Paths are examples of
  // reachability, not dominator/retained-size analysis or proof of ownership.
  const parent = new Int32Array(g.n).fill(-1)
  const via = new Int32Array(g.n).fill(-1)
  const queue = new Uint32Array(g.n)
  const edgeType = (offset) => g.et[g.ei.type][g.edges[offset + g.ei.type]]
  let end = 1
  parent[0] = 0
  for (let head = 0; head < end; head++) {
    const from = queue[head]
    for (let offset = g.starts[from]; offset < g.starts[from + 1]; offset += g.ef.length) {
      const type = edgeType(offset)
      // Shortcut edges are inspector conveniences, not actual retaining references.
      if (type === 'weak' || type === 'shortcut') continue
      const to = g.edges[offset + g.ei.to_node] / g.nf.length
      if (!Number.isInteger(to) || to < 0 || to >= g.n) throw new Error('Invalid heap edge target')
      if (parent[to] !== -1) continue
      parent[to] = from
      via[to] = offset
      queue[end++] = to
    }
  }
  const label = (i) => {
    const type = g.nodeType(i)
    return ['string', 'concatenated string', 'sliced string', 'number', 'bigint'].includes(type)
      ? `[${type}]`
      : `${type}: ${g.nodeName(i)}`
  }
  const path = (i) => {
    const steps = []
    for (let at = i; at !== 0 && steps.length < 30; at = parent[at]) {
      const offset = via[at]
      const type = edgeType(offset)
      const raw = g.edges[offset + g.ei.name_or_index]
      steps.push({
        edge: `${type}: ${['element', 'hidden'].includes(type) ? raw : g.strings[raw]}`,
        to: label(at),
      })
    }
    return steps.reverse()
  }
  const counts = new Map()
  const examples = []
  let newDetached = 0
  let reachableNewDetached = 0
  // Prioritize canvas nodes, then representative DOM classes.
  const candidates = []
  for (let i = 0; i < g.n; i++) {
    if (!g.isDetached(i) || beforeIds.has(g.nodeValue(i, 'id'))) continue
    newDetached++
    if (parent[i] < 0) continue
    reachableNewDetached++
    candidates.push(i)
  }
  candidates.sort(
    (a, b) => Number(/canvas/i.test(g.nodeName(b))) - Number(/canvas/i.test(g.nodeName(a))),
  )
  for (const i of candidates) {
    const name = label(i)
    if ((counts.get(name) ?? 0) >= 2) continue
    counts.set(name, (counts.get(name) ?? 0) + 1)
    examples.push({ node: name, id: g.nodeValue(i, 'id'), path: path(i) })
    if (examples.length >= 20) break
  }
  return { newDetached, reachableNewDetached, examples }
}

export function compareHeaps(baseline, final) {
  const before = summarize(graph(baseline))
  const g = graph(final)
  const after = summarize(g)
  const deltas = compareClasses(before, after)
  const largestCountGrowth = [...deltas].sort((a, b) => b.deltaCount - a.deltaCount).slice(0, 40)
  const largestSelfByteGrowth = [...deltas]
    .sort((a, b) => b.deltaSelfBytes - a.deltaSelfBytes)
    .slice(0, 40)
  const detachedGrowth = deltas
    .filter((row) => row.name.startsWith('detached '))
    .sort((a, b) => b.deltaCount - a.deltaCount)
    .slice(0, 40)
  return {
    scope:
      'Heap graph node counts and shallow self bytes, not retained size. Strong-edge paths exclude weak and shortcut edges; ephemerons and native retention need DevTools verification.',
    sameIsolateRequired: true,
    detachednessField: before.detachednessField && after.detachednessField,
    baseline: {
      nodes: before.nodeCount,
      detached: before.detached,
      detachedSelfBytes: before.detachedSelfBytes,
    },
    final: {
      nodes: after.nodeCount,
      detached: after.detached,
      detachedSelfBytes: after.detachedSelfBytes,
    },
    largestCountGrowth,
    largestSelfByteGrowth,
    detachedGrowth,
    ...rootPaths(g, before.ids),
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [beforePath, afterPath] = process.argv.slice(2)
  if (!beforePath || !afterPath)
    throw new Error(
      'Usage: node benchmarks/analyze-heap.mjs baseline.heapsnapshot final.heapsnapshot',
    )
  const load = (path) => JSON.parse(readFileSync(path, 'utf8'))
  console.log(JSON.stringify(compareHeaps(load(beforePath), load(afterPath)), null, 2))
}
