import { nodeProps } from './kismet-decode.mjs'
import {
  actionTargets,
  buildCallerGraph,
  findOriginatingTouch,
  mainSequenceIndex,
  recursiveLiveNodes,
  resolveVariable,
} from './kismet-graph.mjs'
import { validateOrderSpatially } from './spatial-validate.mjs'

const NUMBERED_VAR_RE = /^[a-z]{0,4}(\d+)$/i // "s1".."s29", "cp3", "7", etc. — a short/no prefix + digits

export function extractSpawnPoints(pkg, actors) {
  return actors
    .filter((a) => a.cls.startsWith('PlayerStart'))
    .map((a) => ({
      actorIndex: a.i,
      actorName: a.name,
      loc: a.loc,
      yawRotatorUnits: a.rot[1], // UE3 Rotator order is [pitch, yaw, roll]; only yaw is ever non-zero for a spawn
    }))
}

function findNumberedFlags(pkg, live) {
  const flags = []
  for (const [idx, props] of live) {
    const cls = pkg.classOf(pkg.exports[idx])
    if (cls !== 'SeqVar_Bool' && cls !== 'SeqVar_Int') continue
    const varName = props.VarName
    if (typeof varName !== 'string') continue
    const m = NUMBERED_VAR_RE.exec(varName)
    if (!m) continue
    flags.push({
      varIdx: idx,
      varName,
      order: Number(m[1]),
      varClass: cls,
    })
  }
  return flags
}

function findSetterActions(pkg, live, flag) {
  const actionClass = flag.varClass === 'SeqVar_Bool' ? 'SeqAct_SetBool' : 'SeqAct_SetInt'
  const setters = []
  for (const [idx, props] of live) {
    if (pkg.classOf(pkg.exports[idx]) !== actionClass) continue
    if (actionTargets(pkg, live, props, flag.varIdx)) setters.push(idx)
  }
  return setters
}

function actorBoundsHalfExtent(actor) {
  return actor?.bounds ? [actor.bounds[3], actor.bounds[4], actor.bounds[5]] : null
}

/**
 * Every `TriggerVolume` actor touched by a live `SeqEvent_Touch`, deduplicated by actor — the honest
 * fallback for a map whose checkpoint-order convention wasn't recognized (never a guessed order).
 */
function genericTriggerVolumeCandidates(pkg, live, actorsByIndex) {
  const seen = new Map()
  for (const [idx, props] of live) {
    if (pkg.classOf(pkg.exports[idx]) !== 'SeqEvent_Touch') continue
    const originatorRef = props.Originator
    if (!(originatorRef > 0)) continue
    const actorIdx = originatorRef - 1
    const actor = actorsByIndex.get(actorIdx)
    if (!actor || actor.cls !== 'TriggerVolume') continue
    if (seen.has(actorIdx)) continue
    seen.set(actorIdx, {
      actorIndex: actorIdx,
      actorName: actor.name,
      loc: actor.loc,
      boundsHalfExtent: actorBoundsHalfExtent(actor),
      reason:
        'TriggerVolume actor touched by live Kismet, but no recognized checkpoint-order convention attributes it to an ordered slot',
    })
  }
  return [...seen.values()]
}

function namedVariableHints(pkg, live) {
  const hints = []
  for (const [idx, props] of live) {
    const cls = pkg.classOf(pkg.exports[idx])
    if (cls !== 'SeqVar_Int' && cls !== 'SeqVar_Object' && cls !== 'SeqVar_Bool') continue
    if (typeof props.VarName === 'string' && !NUMBERED_VAR_RE.test(props.VarName)) {
      hints.push({ varName: props.VarName, varClass: cls })
    }
  }
  return hints
}

/**
 * Full checkpoint-order extraction for one package. Returns `{conventionDetected, checkpoints,
 * orderValidation, unresolvedCheckpointCandidates, warnings}` — see `extract-course.mjs` for how this
 * composes into the final CLI report's `confidence` field.
 */
export function extractCheckpoints(pkg, actors) {
  const warnings = []
  const actorsByIndex = new Map(actors.map((a) => [a.i, a]))

  if (mainSequenceIndex(pkg) < 0) {
    warnings.push('this map has no Main_Sequence Kismet graph at all — nothing to extract')
    return {
      conventionDetected: null,
      flagsFound: 0,
      unresolvedFlagCount: 0,
      checkpoints: [],
      orderValidation: null,
      unresolvedCheckpointCandidates: [],
      namedVariableHints: [],
      warnings,
    }
  }

  const live = recursiveLiveNodes(pkg)
  const flags = findNumberedFlags(pkg, live).sort((a, b) => a.order - b.order)

  if (flags.length < 2) {
    warnings.push(
      flags.length === 0
        ? 'no numbered-variable checkpoint convention (e.g. "s1".."sN") found anywhere in this map\'s live ' +
            'Kismet graph — this map likely tracks checkpoint progress through a different mechanism this ' +
            'tool does not yet recognize (a single shared counter variable, per the LethLavaRings1.udk case ' +
            'supported by this tool).'
        : `only ${flags.length} numbered-variable candidate(s) found — too few to trust as a real ` +
            'per-checkpoint convention (could be coincidental naming).',
    )
    return {
      conventionDetected: null,
      flagsFound: flags.length,
      unresolvedFlagCount: 0,
      checkpoints: [],
      orderValidation: null,
      unresolvedCheckpointCandidates: genericTriggerVolumeCandidates(pkg, live, actorsByIndex),
      namedVariableHints: namedVariableHints(pkg, live),
      warnings,
    }
  }

  const callers = buildCallerGraph(pkg, live)
  const checkpoints = []
  const unresolvedFlags = []

  for (const flag of flags) {
    const setters = findSetterActions(pkg, live, flag)
    if (setters.length === 0) {
      unresolvedFlags.push(flag.varName)
      warnings.push(
        `"${flag.varName}" was found as a numbered flag but no live SeqAct_SetBool/SetInt targets it`,
      )
      continue
    }
    const touches = [
      ...new Set(
        setters.map((s) => findOriginatingTouch(pkg, live, callers, s)).filter((t) => t >= 0),
      ),
    ]
    if (touches.length === 0) {
      unresolvedFlags.push(flag.varName)
      warnings.push(
        `"${flag.varName}": found a setter action but could not trace it back to a SeqEvent_Touch`,
      )
      continue
    }
    if (touches.length > 1) {
      warnings.push(
        `"${flag.varName}": ${touches.length} distinct SeqEvent_Touch ancestors found (ambiguous) — using the first`,
      )
    }
    const originatorRef =
      live.get(touches[0])?.Originator ?? nodeProps(pkg, pkg.exports[touches[0]]).Originator
    const actorIdx = originatorRef > 0 ? originatorRef - 1 : null
    const actor = actorIdx !== null ? actorsByIndex.get(actorIdx) : null
    if (!actor) {
      unresolvedFlags.push(flag.varName)
      warnings.push(
        `"${flag.varName}": SeqEvent_Touch's Originator does not resolve to a live level actor`,
      )
      continue
    }
    if (actor.cls !== 'TriggerVolume') {
      warnings.push(
        `"${flag.varName}" resolved to a ${actor.cls} actor, not a TriggerVolume — kept, but flagged as unusual`,
      )
    }
    checkpoints.push({
      order: flag.order,
      sourceVarName: flag.varName,
      actorIndex: actor.i,
      actorName: actor.name,
      actorClass: actor.cls,
      loc: actor.loc,
      boundsHalfExtent: actorBoundsHalfExtent(actor),
      orderConfidence: 'name-derived',
    })
  }

  checkpoints.sort((a, b) => a.order - b.order)
  const orderValidation = validateOrderSpatially(checkpoints.map((c) => c.loc))
  if (orderValidation.applicable && !orderValidation.corroborates) {
    warnings.push(
      `spatial-coherence check did NOT corroborate the name-derived order (ratio ${orderValidation.ratio.toFixed(3)} ` +
        `vs. the <=0.85 threshold) — the "${flags[0].varName}"-style numbering may not actually encode course order on this map`,
    )
  }
  if (unresolvedFlags.length) {
    warnings.push(
      `${unresolvedFlags.length}/${flags.length} numbered flags could not be resolved to an actor: ${unresolvedFlags.join(', ')}`,
    )
  }

  return {
    conventionDetected:
      flags[0].varClass === 'SeqVar_Bool' ? 'numbered-bool-flags' : 'numbered-int-flags',
    flagsFound: flags.length,
    unresolvedFlagCount: unresolvedFlags.length,
    checkpoints,
    orderValidation,
    unresolvedCheckpointCandidates: genericTriggerVolumeCandidates(pkg, live, actorsByIndex).filter(
      (c) => !checkpoints.some((cp) => cp.actorIndex === c.actorIndex),
    ),
    namedVariableHints: namedVariableHints(pkg, live),
    warnings,
  }
}
