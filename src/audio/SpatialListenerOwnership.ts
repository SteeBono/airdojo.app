/** The shared AudioContext has exactly one listener. During overlapping scene
 * mounts, the most recently registered scene owns it; cleanup restores the
 * previous owner, if still mounted. Tokens also make StrictMode safe. */
export class SpatialListenerOwnership {
  private readonly owners = new Set<symbol>()

  acquire() {
    const token = Symbol('spatial-listener')
    this.owners.add(token)
    return {
      isActive: () => Array.from(this.owners).at(-1) === token,
      release: () => {
        this.owners.delete(token)
      },
    }
  }
}

export const spatialListenerOwnership = new SpatialListenerOwnership()
