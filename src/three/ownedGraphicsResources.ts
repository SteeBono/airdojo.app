interface DisposableGraphicsResource {
  dispose(): void
}

/** Track only resources created by this instance, never loader-owned assets.
 * Keep identities through StrictMode's effect replay: Three resources can be
 * uploaded again after disposal. The owner is collected on actual unmount. */
export class OwnedGraphicsResources {
  private readonly resources = new Set<DisposableGraphicsResource>()

  own<T extends DisposableGraphicsResource>(resource: T): T {
    this.resources.add(resource)
    return resource
  }

  dispose(): void {
    for (const resource of this.resources) resource.dispose()
  }
}
