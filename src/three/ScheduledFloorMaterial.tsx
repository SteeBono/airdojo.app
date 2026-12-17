import { useEffect, useMemo, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  DepthFormat,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  PerspectiveCamera,
  Plane,
  UnsignedShortType,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type Mesh,
  type Texture,
} from 'three'
import { MeshReflectorMaterial } from '@react-three/drei/materials/MeshReflectorMaterial.js'
import { BlurPass } from '@react-three/drei/materials/BlurPass.js'
import { FRAME_PRIORITIES } from './framePriorities'
import { isPresentationScheduled } from './renderFramePacer'

interface ScheduledFloorMaterialProps {
  floor: RefObject<Mesh | null>
  map: Texture
  highQuality: boolean
}

/**
 * Own the planar capture schedule while reusing Drei's existing shading and blur.
 * No patching of the renderer or Fiber's internal subscription list. The material
 * uses the same visual parameters as ReflectiveFloor's previous Drei component.
 * The virtual camera uses a reflected pose and an oblique near plane (Lengyel).
 */
export function ScheduledFloorMaterial({ floor, map, highQuality }: ScheduledFloorMaterialProps) {
  const gl = useThree((s) => s.gl)
  const capture = useMemo(() => {
    const resolution = highQuality ? 512 : 256
    const depth = new DepthTexture(resolution, resolution, UnsignedShortType)
    depth.format = DepthFormat
    const parameters = { minFilter: LinearFilter, magFilter: LinearFilter, type: HalfFloatType }
    const target = new WebGLRenderTarget(resolution, resolution, {
      ...parameters,
      depthTexture: depth,
    })
    const blurred = highQuality ? new WebGLRenderTarget(resolution, resolution, parameters) : null
    const blur = highQuality
      ? new BlurPass({
          gl,
          resolution,
          width: 350,
          height: 140,
          minDepthThreshold: 0.9,
          maxDepthThreshold: 1,
          depthScale: 0.8,
          depthToBlurRatioBias: 0.25,
        })
      : null
    const projection = new Matrix4()
    const material = new MeshReflectorMaterial({})
    Object.assign(material, {
      map,
      mirror: 0.08,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.04,
      mixBlur: highQuality ? 10 : 0,
      mixStrength: 0.22,
      depthScale: highQuality ? 0.8 : 0,
      minDepthThreshold: 0.9,
      maxDepthThreshold: 1,
      depthToBlurRatioBias: 0.25,
      distortion: 1,
      mixContrast: 1,
      hasBlur: highQuality,
      textureMatrix: projection,
      tDiffuse: target.texture,
      tDepth: depth,
      tDiffuseBlur: blurred?.texture ?? target.texture,
    })
    material.defines = {
      ...material.defines,
      ...(highQuality ? { USE_BLUR: '', USE_DEPTH: '' } : {}),
    }
    return {
      material,
      target,
      depth,
      blurred,
      blur,
      projection,
      reflected: new PerspectiveCamera(),
      plane: new Plane(),
      localPlane: new Plane(),
      normal: new Vector3(),
      origin: new Vector3(),
      eye: new Vector3(),
      direction: new Vector3(),
      up: new Vector3(),
      look: new Vector3(),
      clip: new Vector4(),
      corner: new Vector4(),
      rotation: new Matrix4(),
      viewport: new Vector4(),
      scissor: new Vector4(),
    }
  }, [gl, map, highQuality])

  useEffect(
    () => () => {
      capture.material.dispose()
      capture.target.dispose()
      capture.depth.dispose()
      capture.blurred?.dispose()
      if (capture.blur) {
        capture.blur.renderTargetA.dispose()
        capture.blur.renderTargetB.dispose()
        capture.blur.convolutionMaterial.dispose()
        capture.blur.screen.geometry.dispose()
      }
    },
    [capture],
  )

  useFrame(({ scene, camera }) => {
    if (!isPresentationScheduled(gl)) return
    const mesh = floor.current
    if (!mesh || !mesh.visible || !(camera instanceof PerspectiveCamera)) return
    const c = capture
    mesh.updateWorldMatrix(true, false)
    camera.updateWorldMatrix(true, false)
    c.origin.setFromMatrixPosition(mesh.matrixWorld)
    c.normal.set(0, 0, 1).transformDirection(mesh.matrixWorld)
    c.plane.setFromNormalAndCoplanarPoint(c.normal, c.origin)
    camera.getWorldPosition(c.eye)
    const distance = c.plane.distanceToPoint(c.eye)
    if (distance <= 0) return
    c.reflected.position.copy(c.eye).addScaledVector(c.normal, -2 * distance)
    camera.getWorldDirection(c.direction).reflect(c.normal)
    c.rotation.extractRotation(camera.matrixWorld)
    c.up.set(0, 1, 0).transformDirection(c.rotation).reflect(c.normal)
    c.reflected.up.copy(c.up)
    c.reflected.lookAt(c.look.copy(c.reflected.position).add(c.direction))
    c.reflected.near = camera.near
    c.reflected.far = camera.far
    c.reflected.layers.mask = camera.layers.mask
    c.reflected.updateMatrixWorld(true)
    c.reflected.projectionMatrix.copy(camera.projectionMatrix)

    // Convert local floor coordinates into projected reflection texture coordinates.
    c.projection
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(c.reflected.projectionMatrix)
      .multiply(c.reflected.matrixWorldInverse)
      .multiply(mesh.matrixWorld)
    // Clip geometry behind the reflective plane, not behind the actual camera.
    c.localPlane.copy(c.plane).applyMatrix4(c.reflected.matrixWorldInverse)
    c.clip.set(
      c.localPlane.normal.x,
      c.localPlane.normal.y,
      c.localPlane.normal.z,
      c.localPlane.constant,
    )
    const m = c.reflected.projectionMatrix.elements
    c.corner.set(
      (Math.sign(c.clip.x) + m[8]!) / m[0]!,
      (Math.sign(c.clip.y) + m[9]!) / m[5]!,
      -1,
      (1 + m[10]!) / m[14]!,
    )
    const divisor = c.clip.dot(c.corner)
    if (Math.abs(divisor) < 1e-8) return
    c.clip.multiplyScalar(2 / divisor)
    m[2] = c.clip.x
    m[6] = c.clip.y
    m[10] = c.clip.z + 1
    m[14] = c.clip.w
    c.reflected.projectionMatrixInverse.copy(c.reflected.projectionMatrix).invert()

    const previousTarget = gl.getRenderTarget()
    const previousCubeFace = gl.getActiveCubeFace()
    const previousMipmap = gl.getActiveMipmapLevel()
    const previousXr = gl.xr.enabled
    const previousShadows = gl.shadowMap.autoUpdate
    const previousScissorTest = gl.getScissorTest()
    gl.getViewport(c.viewport)
    gl.getScissor(c.scissor)
    try {
      mesh.visible = false
      gl.xr.enabled = false
      gl.shadowMap.autoUpdate = false
      gl.setRenderTarget(c.target)
      gl.state.buffers.depth.setMask(true)
      if (!gl.autoClear) gl.clear()
      gl.render(scene, c.reflected)
      if (c.blur && c.blurred) c.blur.render(gl, c.target, c.blurred)
    } finally {
      mesh.visible = true
      gl.xr.enabled = previousXr
      gl.shadowMap.autoUpdate = previousShadows
      gl.setRenderTarget(previousTarget, previousCubeFace, previousMipmap)
      gl.setViewport(c.viewport)
      gl.setScissor(c.scissor)
      gl.setScissorTest(previousScissorTest)
    }
  }, FRAME_PRIORITIES.OFFSCREEN)

  return <primitive object={capture.material} attach="material" />
}
