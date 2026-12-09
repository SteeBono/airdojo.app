

import { nodeProps } from './kismet-decode.mjs';

/** Export index (0-based) of the map's one `Main_Sequence`, or -1 if the map has no Kismet at all. */
export function mainSequenceIndex(pkg) {
  const level = pkg.levelIndex() + 1;
  return pkg.exports.findIndex((e) => pkg.classOf(e) === 'Sequence' && e.outer === level);
}

/**
 * Recursively collects every node export index reachable from the main sequence's `SequenceObjects`,
 * descending into any nested `Sequence`/`SequenceFrame` container's own `SequenceObjects` too (real
 * maps nest gameplay logic several containers deep — see file header). Returns a `Map<index, props>`
 * so every live node's decoded properties are computed exactly once.
 *
 * A node export UE3 kept around but removed from every `SequenceObjects` list (a "dead" node — the
 * reference editor's own comment: "Maps keep nodes taken out of it... lookups skip those") is correctly
 * excluded, same as upstream.
 */
export function recursiveLiveNodes(pkg) {
  const live = new Map();
  const seq = mainSequenceIndex(pkg);
  if (seq < 0) return live;

  const visitedContainers = new Set();
  const queue = [seq];
  while (queue.length) {
    const containerIdx = queue.shift();
    if (visitedContainers.has(containerIdx)) continue;
    visitedContainers.add(containerIdx);
    const containerProps = nodeProps(pkg, pkg.exports[containerIdx]);
    const refs = Array.isArray(containerProps.SequenceObjects) ? containerProps.SequenceObjects : [];
    for (const ref of refs) {
      if (!(ref > 0)) continue; // 0/negative: None or an import, never a live level node
      const idx = ref - 1;
      if (live.has(idx)) continue;
      live.set(idx, nodeProps(pkg, pkg.exports[idx]));
      const cls = pkg.classOf(pkg.exports[idx]);
      if (cls === 'Sequence' || cls === 'SequenceFrame') queue.push(idx);
    }
  }
  return live;
}

/** Links keyed by `LinkDesc` -> array of 1-based refs, from a decoded node's `VariableLinks`. */
function variableLinksByDesc(props) {
  const map = new Map();
  for (const link of Array.isArray(props?.VariableLinks) ? props.VariableLinks : []) {
    map.set(link.LinkDesc, Array.isArray(link.LinkedVariables) ? link.LinkedVariables : []);
  }
  return map;
}

/**
 * Resolves a 1-based `LinkedVariables` reference to the live node index it actually denotes, following
 * one hop of `SeqVar_Named` indirection if present (a `SeqVar_Named`'s `FindVarName` property names a
 * *different* live variable node to use instead, matched by that node's own `VarName` property — UE3's
 * "find variable by name" mechanism). Returns `null` if the ref is empty/unresolvable.
 */
export function resolveVariable(pkg, live, ref) {
  if (!(ref > 0)) return null;
  const idx = ref - 1;
  const props = live.get(idx) ?? (pkg.exports[idx] ? nodeProps(pkg, pkg.exports[idx]) : null);
  if (!props) return null;
  if (pkg.classOf(pkg.exports[idx]) !== 'SeqVar_Named') return idx;
  const wanted = props.FindVarName;
  if (!wanted) return null;
  for (const [k, p] of live) {
    if (k !== idx && p.VarName === wanted) return k;
  }
  return null;
}

/** `Map<calleeIndex, callerIndex[]>` — every live node whose `OutputLinks` lead into another live node. */
export function buildCallerGraph(pkg, live) {
  const callers = new Map();
  for (const [k, props] of live) {
    for (const out of Array.isArray(props.OutputLinks) ? props.OutputLinks : []) {
      for (const link of Array.isArray(out?.Links) ? out.Links : []) {
        if (!(link.LinkedOp > 0)) continue;
        const callee = link.LinkedOp - 1;
        if (!live.has(callee)) continue; // only follow edges that stay inside the live set
        if (!callers.has(callee)) callers.set(callee, []);
        callers.get(callee).push(k);
      }
    }
  }
  return callers;
}

/**
 * Unbounded backward BFS from node `start` through the caller graph, returning the index of the
 * nearest `SeqEvent_Touch` ancestor, or -1 if none is reachable. Deliberately not depth-limited (the
 * reference editor's own `touchOf()` gives up after 4 hops and only ever follows one caller per hop) —
 * `maxDepth` is a generous safety cap against a pathological cycle, not a tuned "real maps only go this
 * deep" assumption.
 */
export function findOriginatingTouch(pkg, live, callers, start, maxDepth = 64) {
  const visited = new Set([start]);
  let frontier = [start];
  for (let depth = 0; depth < maxDepth && frontier.length; depth++) {
    const next = [];
    for (const node of frontier) {
      for (const caller of callers.get(node) ?? []) {
        if (pkg.classOf(pkg.exports[caller]) === 'SeqEvent_Touch') return caller;
        if (!visited.has(caller)) {
          visited.add(caller);
          next.push(caller);
        }
      }
    }
    frontier = next;
  }
  return -1;
}

export function actionTargets(pkg, live, actionProps, wantedIdx) {
  for (const refs of variableLinksByDesc(actionProps).values()) {
    for (const ref of refs) {
      if (resolveVariable(pkg, live, ref) === wantedIdx) return true;
    }
  }
  return false;
}

export { variableLinksByDesc };
