import type { GamepadSnapshot } from './gamepad'

export function neutralInput(snapshot: GamepadSnapshot): GamepadSnapshot {
  return {
    ...snapshot,
    stick: { x: 0, y: 0 },
    cameraStick: { x: 0, y: 0 },
    rawStick: snapshot.rawStick ? { x: 0, y: 0 } : undefined,
    analogThrottle: snapshot.analogThrottle ? { accelerate: 0, reverse: 0 } : undefined,
    buttons: Object.fromEntries(
      Object.keys(snapshot.buttons).map((key) => [key, false]),
    ) as GamepadSnapshot['buttons'],
    rawButtonsPressed: [],
  }
}

export function isNeutral(snapshot: GamepadSnapshot): boolean {
  return (
    !snapshot.rawButtonsPressed.some(Boolean) &&
    !Object.values(snapshot.buttons).some(Boolean) &&
    (!snapshot.analogThrottle ||
      (snapshot.analogThrottle.accelerate === 0 && snapshot.analogThrottle.reverse === 0)) &&
    Math.hypot(snapshot.stick.x, snapshot.stick.y) < 0.2 &&
    Math.hypot(snapshot.cameraStick.x, snapshot.cameraStick.y) < 0.2
  )
}

/** A shared latch that remains closed after UI dismissal until physical controls are released. */
export function createGameplayInputGate() {
  let releaseRequired = false
  return {
    requestRelease() {
      releaseRequired = true
    },
    filter(
      snapshot: GamepadSnapshot,
      blocked: boolean,
    ): {
      snapshot: GamepadSnapshot
      ready: boolean
    } {
      if (blocked || snapshot.rawButtonsPressed[9]) releaseRequired = true
      else if (releaseRequired && isNeutral(snapshot)) releaseRequired = false
      return {
        snapshot: releaseRequired ? neutralInput(snapshot) : snapshot,
        ready: !releaseRequired,
      }
    },
  }
}
