
export interface ThrottledPublisher {
  /**
   * Returns whether the caller should publish this tick. `intervalMs` is read fresh on every call
   * (not captured at creation) — matching the pre-extraction code, which read its
   * `hudUpdateIntervalMs` prop fresh on every tick rather than freezing it at mount. `forceImmediate`
   * is the caller's own mode-specific "a discrete event happened" check. Advances the internal
   * timestamp cursor exactly when it returns `true` — matching every driver's pre-extraction
   * behavior of only updating `lastHudPublishMsRef` inside its own `if (dueForPublish)` block.
   */
  shouldPublish(nowMs: number, intervalMs: number, forceImmediate: boolean): boolean
}

export function createThrottledPublisher(): ThrottledPublisher {
  let lastPublishMs: number | null = null

  return {
    shouldPublish(nowMs: number, intervalMs: number, forceImmediate: boolean): boolean {
      const due = forceImmediate || lastPublishMs === null || nowMs - lastPublishMs >= intervalMs
      if (due) lastPublishMs = nowMs
      return due
    },
  }
}
