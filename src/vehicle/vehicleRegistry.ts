

export interface NativeCarAllocation<TParticipant> {
  readonly carId: number
  readonly participant: TParticipant
}

export class VehicleRegistry<TParticipant extends object = object> {
  private readonly participants = new Set<TParticipant>()
  private readonly nativeCarAllocations = new Map<string, NativeCarAllocation<TParticipant>>()

  /** Idempotent — returns `false` (a no-op) if `participant` is already registered, `true` if newly
   *  added. Safe to call repeatedly from a React effect that may double-invoke under StrictMode. */
  register(participant: TParticipant): boolean {
    if (this.participants.has(participant)) return false
    this.participants.add(participant)
    return true
  }

  unregister(participant: TParticipant): void {
    this.participants.delete(participant)
  }

  has(participant: TParticipant): boolean {
    return this.participants.has(participant)
  }

  /** Registration-order enumeration (`Set` preserves insertion order). */
  values(): readonly TParticipant[] {
    return Array.from(this.participants)
  }

  get size(): number {
    return this.participants.size
  }

  /** True if `vehicleId` already has a native car allocated in the current generation — checked BEFORE
   *  spawning, by whichever code path is about to call `recordNativeCarAllocation()`, so an unsupported
   *  dynamic remount can be rejected instead of silently creating an orphan. */
  hasNativeCarForVehicleId(vehicleId: string): boolean {
    return this.nativeCarAllocations.has(vehicleId)
  }

  /** Non-destructive peek at `vehicleId`'s current native allocation, or `undefined` if none. Used both
   *  to validate a pending removal request against the registry's CURRENT state before acting on it
   *  (see `PhysicsWorldController.processPendingRemovals()`), and by any caller that just needs to read
   *  the current allocation (e.g. a diagnostics HUD) without mutating anything. */
  getNativeCarAllocation(vehicleId: string): NativeCarAllocation<TParticipant> | undefined {
    return this.nativeCarAllocations.get(vehicleId)
  }

  /** Called once by whichever code path successfully spawns a new native RocketSim car for the current
   *  world generation — never by `register()` itself, since logical registration and native allocation
   *  are deliberately independent events (a participant could register before its car exists, or a car
   *  could outlive its participant's registration). `vehicleId` must be the same stable identifier a
   *  caller will later pass to `hasNativeCarForVehicleId()`/`getNativeCarAllocation()`. */
  recordNativeCarAllocation(vehicleId: string, carId: number, participant: TParticipant): void {
    this.nativeCarAllocations.set(vehicleId, { carId, participant })
  }

  releaseNativeCarAllocation(vehicleId: string): NativeCarAllocation<TParticipant> | undefined {
    const entry = this.nativeCarAllocations.get(vehicleId)
    if (!entry) return undefined
    this.nativeCarAllocations.delete(vehicleId)
    return entry
  }

  get nativeCarCount(): number {
    return this.nativeCarAllocations.size
  }

  getOrphanedAllocations(): readonly { vehicleId: string; carId: number }[] {
    const orphans: { vehicleId: string; carId: number }[] = []
    for (const [vehicleId, entry] of this.nativeCarAllocations) {
      if (!this.participants.has(entry.participant)) {
        orphans.push({ vehicleId, carId: entry.carId })
      }
    }
    return orphans
  }

  /** Clears logical registrations AND every native allocation. Must be called exactly when the
   *  underlying arena itself is torn down (a new generation via `recreate()`, or `dispose()`) — i.e.
   *  only when native car allocations genuinely reset to zero, never on an individual participant's
   *  ordinary `unregister()`. */
  clear(): void {
    this.participants.clear()
    this.nativeCarAllocations.clear()
  }
}
