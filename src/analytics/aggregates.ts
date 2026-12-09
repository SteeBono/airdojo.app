import type { StoredAttempt, TargetLabel } from '@/persistence/db'
import { bucketRollDeg } from './classify'

export const MIN_SAMPLE_SIZE = 5

export interface AccuracyStats {
  count: number
  accuracy: number
  avgAngularErrorDeg: number
  avgReactionTimeMs: number
  hasEnoughData: boolean
}

function statsFor(attempts: StoredAttempt[]): AccuracyStats {
  const count = attempts.length
  if (count === 0) {
    return {
      count: 0,
      accuracy: 0,
      avgAngularErrorDeg: 0,
      avgReactionTimeMs: 0,
      hasEnoughData: false,
    }
  }
  const correct = attempts.filter((a) => a.withinTolerance).length
  const avgAngularErrorDeg = attempts.reduce((sum, a) => sum + a.angularErrorDeg, 0) / count
  const avgReactionTimeMs = attempts.reduce((sum, a) => sum + a.reactionTimeMs, 0) / count
  return {
    count,
    accuracy: correct / count,
    avgAngularErrorDeg,
    avgReactionTimeMs,
    hasEnoughData: count >= MIN_SAMPLE_SIZE,
  }
}

export interface OverallStats {
  all: AccuracyStats

  unassisted: AccuracyStats
  assisted: AccuracyStats
}

export function computeOverallStats(attempts: StoredAttempt[]): OverallStats {
  return {
    all: statsFor(attempts),
    unassisted: statsFor(attempts.filter((a) => a.assistLevel === 'none')),
    assisted: statsFor(attempts.filter((a) => a.assistLevel !== 'none')),
  }
}

export interface RollBucketStats extends AccuracyStats {
  rollBucketDeg: number
}

export function computeByRollBucket(attempts: StoredAttempt[]): RollBucketStats[] {
  const buckets = new Map<number, StoredAttempt[]>()
  for (const attempt of attempts) {
    const bucket = bucketRollDeg(attempt.rollDeg)
    const group = buckets.get(bucket) ?? []
    group.push(attempt)
    buckets.set(bucket, group)
  }
  return Array.from(buckets.entries())
    .map(([rollBucketDeg, group]) => ({ rollBucketDeg, ...statsFor(group) }))
    .sort((a, b) => a.rollBucketDeg - b.rollBucketDeg)
}

export interface TargetLabelStats extends AccuracyStats {
  targetLabel: TargetLabel
}

export function computeByTargetLabel(attempts: StoredAttempt[]): TargetLabelStats[] {
  const labels: TargetLabel[] = ['up', 'down', 'left', 'right', 'other']
  return labels
    .map((targetLabel) => ({
      targetLabel,
      ...statsFor(attempts.filter((a) => a.targetLabel === targetLabel)),
    }))
    .filter((stats) => stats.count > 0)
}

export interface SessionSummaryStats extends AccuracyStats {
  sessionId: string
  startedAtMs: number
}

export function computeSessionHistory(attempts: StoredAttempt[]): SessionSummaryStats[] {
  const sessions = new Map<string, StoredAttempt[]>()
  for (const attempt of attempts) {
    const group = sessions.get(attempt.sessionId) ?? []
    group.push(attempt)
    sessions.set(attempt.sessionId, group)
  }
  return Array.from(sessions.entries())
    .map(([sessionId, group]) => ({
      sessionId,
      startedAtMs: Math.min(...group.map((a) => a.timestampMs)),
      ...statsFor(group),
    }))
    .sort((a, b) => b.startedAtMs - a.startedAtMs)
}
