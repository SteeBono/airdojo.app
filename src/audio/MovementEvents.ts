export interface MovementTelemetry {
  isOnGround: boolean
  isFlipping: boolean
  hasJumped: boolean
  hasDoubleJumped: boolean
  hasFlipped: boolean
}

export type MovementEvent = 'jump' | 'doubleJump' | 'dodge'

export class MovementEvents {
  private previous?: MovementTelemetry

  reset(): void {
    this.previous = undefined
  }

  update(input: MovementTelemetry): MovementEvent | undefined {
    const previous = this.previous
    this.previous = {
      isOnGround: input.isOnGround,
      isFlipping: input.isFlipping,
      hasJumped: input.hasJumped,
      hasDoubleJumped: input.hasDoubleJumped,
      hasFlipped: input.hasFlipped,
    }
    if (!previous) return
    if ((input.hasFlipped && !previous.hasFlipped) || (input.isFlipping && !previous.isFlipping))
      return 'dodge'
    if (input.hasDoubleJumped && !previous.hasDoubleJumped) return 'doubleJump'
    if (input.hasJumped && !previous.hasJumped) return 'jump'
  }
}
