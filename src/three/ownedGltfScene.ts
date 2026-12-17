import { BufferGeometry, Material, Mesh, Object3D, Texture } from 'three'
import { OwnedGraphicsResources } from './ownedGraphicsResources'

/** Clone a static GLTF scene for one mounted renderer. The loader cache must never
 * acquire renderer disposal listeners through a rendered material/geometry/texture.
 * Texture clones share decoded image data, not the renderer-facing Texture object.
 */
export function createOwnedGltfScene(source: Object3D) {
  const resources = new OwnedGraphicsResources()
  const geometries = new Map<BufferGeometry, BufferGeometry>()
  const materials = new Map<Material, Material>()
  const textures = new Map<Texture, Texture>()
  const instance = source.clone(true)

  function cloneTexture(texture: Texture): Texture {
    let copy = textures.get(texture)
    if (!copy) {
      copy = resources.own(texture.clone())
      textures.set(texture, copy)
    }
    return copy
  }

  function cloneMaterial(material: Material): Material {
    let copy = materials.get(material)
    if (!copy) {
      copy = resources.own(material.clone())
      // GLTFLoader uses built-in materials with texture maps as direct properties.
      // Preserve aliases (e.g. roughnessMap === metalnessMap) within this instance.
      for (const [key, value] of Object.entries(material)) {
        if (value instanceof Texture) {
          Reflect.set(copy, key, cloneTexture(value))
        }
      }
      materials.set(material, copy)
    }
    return copy
  }

  instance.traverse((object) => {
    if (!(object instanceof Mesh)) return
    const sourceGeometry = object.geometry

    let geometry = geometries.get(sourceGeometry)

    if (!geometry) {
      const clonedGeometry = resources.own(sourceGeometry.clone() as BufferGeometry)

      geometries.set(sourceGeometry, clonedGeometry)
      geometry = clonedGeometry
    }

    object.geometry = geometry
    object.material = Array.isArray(object.material)
      ? object.material.map(cloneMaterial)
      : cloneMaterial(object.material)
  })

  return { instance, resources }
}
