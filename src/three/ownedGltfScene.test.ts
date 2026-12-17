import { describe, expect, it, vi } from 'vitest'
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three'
import { createOwnedGltfScene } from './ownedGltfScene'

function fixture() {
  const texture = new Texture()
  texture.name = 'packed map'
  const material = new MeshStandardMaterial({ roughnessMap: texture, metalnessMap: texture })
  material.name = 'Graphite seam substrate'
  const geometry = new BoxGeometry()
  const source = new Group()
  source.add(new Mesh(geometry, material), new Mesh(geometry, [material, material]))
  return { source, texture, material, geometry }
}

describe('createOwnedGltfScene', () => {
  it('isolates cached GPU-facing objects and preserves aliases and image data', () => {
    const { source, texture, material, geometry } = fixture()
    const first = createOwnedGltfScene(source)
    const second = createOwnedGltfScene(source)
    const a = first.instance.children[0] as Mesh<BoxGeometry, MeshStandardMaterial>
    const b = first.instance.children[1] as Mesh<BoxGeometry, MeshStandardMaterial[]>
    const c = second.instance.children[0] as Mesh<BoxGeometry, MeshStandardMaterial>
    expect(a.geometry).not.toBe(geometry)
    expect(a.geometry).not.toBe(c.geometry)
    expect(a.geometry).toBe(b.geometry)
    expect(a.material).not.toBe(material)
    expect(a.material).not.toBe(c.material)
    expect(b.material).toEqual([a.material, a.material])
    expect(a.material.name).toBe(material.name)
    expect(a.material.roughnessMap).not.toBe(texture)
    expect(a.material.roughnessMap).not.toBe(c.material.roughnessMap)
    expect(a.material.roughnessMap).toBe(a.material.metalnessMap)
    expect(a.material.roughnessMap!.source).toBe(texture.source)
  })

  it('disposes each owned resource once per cleanup without touching cache or another scene', () => {
    const { source, texture, material, geometry } = fixture()
    const cached = [texture, material, geometry].map((resource) => vi.spyOn(resource, 'dispose'))
    const first = createOwnedGltfScene(source)
    const second = createOwnedGltfScene(source)
    const a = first.instance.children[0] as Mesh<BoxGeometry, MeshStandardMaterial>
    const b = second.instance.children[0] as Mesh<BoxGeometry, MeshStandardMaterial>
    const disposed = [a.geometry, a.material, a.material.roughnessMap!].map((resource) =>
      vi.spyOn(resource, 'dispose'),
    )
    const other = [b.geometry, b.material, b.material.roughnessMap!].map((resource) =>
      vi.spyOn(resource, 'dispose'),
    )
    first.resources.dispose()
    for (const spy of disposed) expect(spy).toHaveBeenCalledTimes(1)
    for (const spy of [...cached, ...other]) expect(spy).not.toHaveBeenCalled()
    // StrictMode effect replay can upload the same objects again.
    first.resources.dispose()
    for (const spy of disposed) expect(spy).toHaveBeenCalledTimes(2)
    second.resources.dispose()
    for (const spy of other) expect(spy).toHaveBeenCalledTimes(1)
  })
})
