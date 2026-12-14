import { BackSide, Color } from 'three'
import { useMemo } from 'react'
import { OPEN_ROOF_VISUAL } from './arenaVisual'
import { ARENA_SKY_VERTEX, ARENA_SKY_FRAGMENT } from './arenaSkyShaders'

/** Arena-only background. R3F owns/disposes the declarative geometry/material.
 * No camera callback, textures, lighting changes or physics objects. */
export function ArenaSky({ minimal = false }: { minimal?: boolean }) {
  const uniforms = useMemo(
    () => ({
      zenithColor: { value: new Color(OPEN_ROOF_VISUAL.skyZenith) },
      midColor: { value: new Color(OPEN_ROOF_VISUAL.skyMid) },
      horizonColor: { value: new Color(OPEN_ROOF_VISUAL.skyHorizon) },
      belowColor: { value: new Color(OPEN_ROOF_VISUAL.skyBelow) },
      cloudLight: { value: new Color(OPEN_ROOF_VISUAL.cloudLight) },
      cloudShadow: { value: new Color(OPEN_ROOF_VISUAL.cloudShadow) },
      cloudOpacity: { value: OPEN_ROOF_VISUAL.cloudOpacity },
      cloudScale: { value: OPEN_ROOF_VISUAL.cloudScale },
    }),
    [],
  )
  const defines = useMemo(
    () => ({
      AD_SKY_CLOUDS: 1,
      ...(minimal ? { AD_SKY_MINIMAL: 1 } : {}),
    }),
    [minimal],
  )
  return (
    <mesh name="arena-open-sky" renderOrder={-1000} frustumCulled={false}>
      <sphereGeometry args={[1, 24, 16]} />
      <shaderMaterial
        key={minimal ? 'minimal' : 'standard'}
        uniforms={uniforms}
        defines={defines}
        vertexShader={ARENA_SKY_VERTEX}
        fragmentShader={ARENA_SKY_FRAGMENT}
        side={BackSide}
        depthWrite={false}
        depthTest={false}
        fog={false}
        toneMapped={false}
      />
    </mesh>
  )
}
