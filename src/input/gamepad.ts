import { useEffect, useSyncExternalStore } from 'react'
import { DEFAULT_DEADZONE } from '@/constants/inputDefaults'
import { DEFAULT_BINDINGS, type Bindings, type LogicalButtonAction } from './bindings'
import { applyStickResponse, unitButton, type StickValue } from './controlResponse'

export interface GamepadSnapshot {
  connected: boolean
  id: string | null
  /** Deadzone-applied, Y-flip-corrected stick reading: y > 0 means "up" (engine convention). */
  stick: { x: number; y: number }

  /** Raw gameplay stick, Y flipped but before deadzone. Absent for keyboard or snapshots without raw axes. */
  rawStick?: StickValue
  /** Independent trigger values; undefined retains digital fallback for keyboard. */
  analogThrottle?: { accelerate: number; reverse: number }
  /** Same hardware sample that produced the snapshot, for opt-in diagnostics only. */
  rawGamepad?: {
    index: number
    id: string
    mapping?: GamepadMappingType
    timestamp: number
    sampledAt: number
    axes: number[]
    buttons: { pressed: boolean; value: number }[]
  }
  cameraStick: { x: number; y: number }
  buttons: Record<LogicalButtonAction, boolean>
  /** All physical button states, by index — used for the rebinding UI ("press a button to assign"). */
  rawButtonsPressed: boolean[]
}

const DISCONNECTED_SNAPSHOT: GamepadSnapshot = {
  connected: false,
  id: null,
  stick: { x: 0, y: 0 },
  cameraStick: { x: 0, y: 0 },
  buttons: {
    rollLeft: false,
    rollRight: false,
    powerslide: false,
    freeAirRoll: false,
    accelerate: false,
    boost: false,
    reverse: false,
    jump: false,
    reset: false,
    respawn: false,
    rearView: false,
    ballCam: false,
    ballOnRoof: false,
    ballInFront: false,
    ballPass: false,
    ballLaunch: false,
    trainingAssists: false,
  },
  rawButtonsPressed: [],
}

function applyDeadzone(value: number, deadzone: number): number {
  return Math.abs(value) < deadzone ? 0 : value
}

/**
 * Converts a raw W3C Standard Gamepad into our snapshot shape. This is the
 * one place the Gamepad API's axis-sign quirk (-1 = up) gets flipped — every
 * downstream consumer (engine, UI) only ever sees "y > 0 = up".
 */
function toSnapshot(pad: Gamepad, bindings: Bindings, deadzone: number): GamepadSnapshot {
  const [xIndex, yIndex] = bindings.stick === 'left' ? [0, 1] : [2, 3]
  const [cameraXIndex, cameraYIndex] = bindings.stick === 'left' ? [2, 3] : [0, 1]
  const rawX = pad.axes[xIndex] ?? 0
  const rawY = pad.axes[yIndex] ?? 0
  const rawCameraX = pad.axes[cameraXIndex] ?? 0
  const rawCameraY = pad.axes[cameraYIndex] ?? 0

  const buttons = Object.fromEntries(
    (Object.entries(bindings.buttons) as [LogicalButtonAction, number][]).map(([action, index]) => [
      action,
      pad.buttons[index]?.pressed ?? false,
    ]),
  ) as Record<LogicalButtonAction, boolean>

  return {
    connected: true,
    id: pad.id,
    rawStick: { x: rawX, y: -rawY },
    stick: applyStickResponse({ x: rawX, y: -rawY }, deadzone),
    analogThrottle: {
      accelerate: unitButton(
        pad.buttons[bindings.buttons.accelerate]?.value ?? Number(buttons.accelerate),
      ),
      reverse: unitButton(pad.buttons[bindings.buttons.reverse]?.value ?? Number(buttons.reverse)),
    },
    rawGamepad: {
      index: pad.index,
      id: pad.id,
      mapping: pad.mapping,
      timestamp: pad.timestamp,
      sampledAt: performance.now(),
      axes: Array.from(pad.axes),
      buttons: pad.buttons.map((b) => ({ pressed: b.pressed, value: b.value })),
    },
    cameraStick: {
      x: applyDeadzone(rawCameraX, deadzone),
      y: applyDeadzone(-rawCameraY, deadzone),
    },
    buttons,
    rawButtonsPressed: pad.buttons.map((b) => b.pressed),
  }
}

/** Prefer the standard virtual pad exposed by tools such as Steam Input. */
export function selectGamepad(pads: readonly (Gamepad | null)[]): Gamepad | null {
  let firstConnected: Gamepad | null = null

  for (const pad of pads) {
    if (!pad?.connected) continue
    if (pad.mapping === 'standard') return pad
    firstConnected ??= pad
  }

  return firstConnected
}

/**
 * Polls navigator.getGamepads() once per animation frame (required — the
 * `gamepadconnected` event alone doesn't deliver live axis values in
 * Chrome) and fans the latest snapshot out to subscribers via
 * useSyncExternalStore, without ever triggering a React re-render itself.
 * Ref-counted start/stop so multiple consumers (Settings, Training) can
 * share a single polling loop safely.
 */
class GamepadManager {
  private snapshot: GamepadSnapshot = DISCONNECTED_SNAPSHOT
  private listeners = new Set<() => void>()
  private rafId: number | null = null
  private activeCount = 0
  private bindings: Bindings = DEFAULT_BINDINGS
  private deadzone = DEFAULT_DEADZONE

  configure(bindings: Bindings, deadzone: number): void {
    this.bindings = bindings
    this.deadzone = deadzone
  }

  start = (): void => {
    this.activeCount += 1
    if (this.rafId == null) this.loop()
  }

  stop = (): void => {
    this.activeCount = Math.max(0, this.activeCount - 1)
    if (this.activeCount === 0 && this.rafId != null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
  }

  private loop = (): void => {
    this.poll()
    this.rafId = requestAnimationFrame(this.loop)
  }

  private poll(): void {
    let pads: readonly (Gamepad | null)[] = []
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
        pads = navigator.getGamepads()
      }
    } catch {
      // The Gamepad API can be blocked by browser permissions policy.
      // Keyboard and mouse input must remain available.
    }
    const pad = selectGamepad(pads)
    const next = pad ? toSnapshot(pad, this.bindings, this.deadzone) : DISCONNECTED_SNAPSHOT
    this.snapshot = next
    this.listeners.forEach((listener) => listener())
  }

  getSnapshot = (): GamepadSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
}

export const gamepadManager = new GamepadManager()

/** React hook: live gamepad snapshot, re-rendering the caller every frame a pad is connected. */
export function useGamepad(bindings: Bindings = DEFAULT_BINDINGS, deadzone = DEFAULT_DEADZONE) {
  useEffect(() => {
    gamepadManager.configure(bindings, deadzone)
  }, [bindings, deadzone])

  useEffect(() => {
    gamepadManager.start()
    return gamepadManager.stop
  }, [])

  return useSyncExternalStore(gamepadManager.subscribe, gamepadManager.getSnapshot)
}
