import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Color, DoubleSide, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three'
import { nativeTransformToThree } from '@/maps/componentTransform'
import type { NativeMapComponent, NativeMapDefinitionV1 } from '@/maps/types'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { NativeMapGeometryCache } from './nativeMapGeometryCache'
import { useSettingsStore } from '@/state/settingsStore'
import { buildNativeRingBatches, type NativeRingBatch } from './nativeMapRingBatches'

const COMPONENT_COLOR: Record<NativeMapComponent['type'], string> = {
  ring: '#f97316',
  platform: '#78716c',
  wall: '#57534e',
  ramp: '#a8a29e',
  obstacle: '#dc2626',
  'trigger-volume': '#22d3ee',
}

/**
 * Improve 3D Spatial Orientation, Requirement 5: ring readability by
 * checkpoint status. `'unknown'` (no `checkpointsPassed` supplied at all,
 * e.g. `/physics-lab`'s dev-only map preview) keeps the original single
 * orange color — this is purely additive, not a behavior change for any
 * existing caller that doesn't pass progress.
 */
type RingStatus = 'next' | 'next-requires-orientation' | 'completed' | 'future' | 'unknown'

const RING_STYLE: Record<
  RingStatus,
  {
    color: string
    emissive: string
    emissiveIntensity: number
  }
> = {
  // Bright, saturated highlight — the one ring that actually matters right now.
  next: {
    color: '#facc15',
    emissive: '#f59e0b',
    emissiveIntensity: 0.35,
  },

  'next-requires-orientation': {
    color: '#c084fc',
    emissive: '#a855f7',
    emissiveIntensity: 0.45,
  },
  // Muted/desaturated — visually "done," deliberately less prominent than future rings.
  completed: {
    color: '#64748b',
    emissive: '#000000',
    emissiveIntensity: 0,
  },
  // Default orange, but not highlighted — present and visible, just not the current objective.
  future: {
    color: '#fb923c',
    emissive: '#000000',
    emissiveIntensity: 0,
  },
  unknown: {
    color: '#f97316',
    emissive: '#000000',
    emissiveIntensity: 0,
  },
}

function buildCheckpointStatusByRingId(
  map: NativeMapDefinitionV1,
  checkpointsPassed: number | undefined,
): ReadonlyMap<string, RingStatus> {
  const statusByRingId = new Map<string, RingStatus>()
  if (checkpointsPassed === undefined) return statusByRingId
  const ordered = [...map.checkpoints].sort((a, b) => a.order - b.order)
  ordered.forEach((checkpoint, index) => {
    if (!checkpoint.ringComponentId) return
    const status: RingStatus =
      index < checkpointsPassed
        ? 'completed'
        : index === checkpointsPassed
          ? checkpoint.requiredOrientation
            ? 'next-requires-orientation'
            : 'next'
          : 'future'
    statusByRingId.set(checkpoint.ringComponentId, status)
  })
  return statusByRingId
}

function useComponentGroupTransform(component: NativeMapComponent) {
  return useMemo(() => {
    const { position, orientation } = nativeTransformToThree(component.transform)
    const [x, y, z, w] = orientation.quaternion
    return { position, quaternion: new Quaternion(x, y, z, w) }
  }, [component.transform])
}

const ComponentMesh = memo(function ComponentMesh({
  component,
  ringStatus,
  geometries,
}: {
  component: NativeMapComponent
  ringStatus: RingStatus
  geometries: NativeMapGeometryCache
}) {
  const { position, quaternion } = useComponentGroupTransform(component)
  const color = COMPONENT_COLOR[component.type]

  if (component.transform.scale?.some((s) => Math.abs(s - 1) > 1e-6)) {
    console.warn(
      `NativeMapRenderer: component "${component.id}" has a non-default transform.scale, which is not supported.`,
    )
  }

  switch (component.type) {
    case 'ring': {
      const style = RING_STYLE[ringStatus]
      return (
        <group position={position} quaternion={quaternion} scale={UU_TO_SCENE}>
          <mesh geometry={geometries.getRingGeometry(component.majorRadius, component.minorRadius)}>
            <meshStandardMaterial
              color={style.color}
              emissive={style.emissive}
              emissiveIntensity={style.emissiveIntensity}
              metalness={0}
              roughness={0.8}
              envMapIntensity={0.1}
              side={DoubleSide}
            />
          </mesh>
          {/* Directional guidance beacon (Requirement 5) — only for the single next-required ring,
              never animated, purely a static vertical marker so the right ring reads from far away,
              before its own silhouette is legible. */}
          {(ringStatus === 'next' || ringStatus === 'next-requires-orientation') && (
            <mesh
              position={[0, component.majorRadius + component.minorRadius + 80, 0]}
              rotation={[0, 0, Math.PI]}
            >
              <coneGeometry args={[35, 60, 4]} />
              <meshBasicMaterial color={RING_STYLE[ringStatus].emissive} />
            </mesh>
          )}
        </group>
      )
    }
    case 'platform': {
      const [halfLength, halfWidth, halfHeight] = component.halfExtents
      const recoveryPlatform = component.id.startsWith('course-platform-')
      return (
        <group position={position} quaternion={quaternion} scale={UU_TO_SCENE}>
          <mesh
            geometry={geometries.getBoxGeometry('box', component.halfExtents)}
            receiveShadow={recoveryPlatform}
          >
            <meshStandardMaterial
              color={recoveryPlatform ? '#526579' : color}
              roughness={recoveryPlatform ? 0.85 : 1}
              metalness={recoveryPlatform ? 0.05 : 0}
            />
          </mesh>
          {/* Thin visual launch-edge marking; collision geometry remains the single solid box. */}
          {recoveryPlatform && (
            <mesh position={[0, halfHeight + 0.5, -halfLength + 12]}>
              <boxGeometry args={[halfWidth * 2 - 20, 1, 16]} />
              <meshBasicMaterial color="#facc15" toneMapped={false} />
            </mesh>
          )}
        </group>
      )
    }
    case 'wall':
    case 'ramp':
      return (
        <group position={position} quaternion={quaternion} scale={UU_TO_SCENE}>
          <mesh geometry={geometries.getBoxGeometry('box', component.halfExtents)}>
            <meshStandardMaterial color={color} />
          </mesh>
        </group>
      )
    case 'obstacle':
      return (
        <group position={position} quaternion={quaternion} scale={UU_TO_SCENE}>
          <mesh
            geometry={
              component.shape === 'box'
                ? geometries.getBoxGeometry('obstacle-box', component.dimensions)
                : component.shape === 'sphere'
                  ? geometries.getSphereGeometry(component.dimensions[0])
                  : geometries.getCylinderGeometry(component.dimensions[0], component.dimensions[2])
            }
          >
            <meshStandardMaterial color={color} />
          </mesh>
        </group>
      )
    case 'trigger-volume':
      return (
        <group position={position} quaternion={quaternion} scale={UU_TO_SCENE}>
          <mesh geometry={geometries.getBoxGeometry('trigger', component.halfExtents)}>
            <meshBasicMaterial color={color} wireframe transparent opacity={0.5} />
          </mesh>
        </group>
      )
  }
})

interface NativeMapRendererProps {
  map: NativeMapDefinitionV1
  /**
   * Improve 3D Spatial Orientation, Requirement 5 — omit entirely for a map preview with no live
   * gameplay progress (e.g. `/physics-lab`), which renders every ring in its original undifferentiated
   * color. `NativeCourseDriver.tsx`'s own runtime status (`checkpointsPassed`) is the source of truth;
   * this component never tracks progress itself (still "visual-only, no gameplay logic" below).
   */
  checkpointsPassed?: number
}

/** Static ring instances share a material. Highlighted rings are rendered separately using the
 * original emissive material and guidance beacon, so no custom shader or status-color compromise
 * is necessary. A compact active prefix avoids degenerate (zero-scale) instance matrices. */
const RingBatchMesh = memo(
  function RingBatchMesh({
    batch,
    statuses,
    geometries,
  }: {
    batch: NativeRingBatch
    statuses: ReadonlyMap<string, RingStatus>
    geometries: NativeMapGeometryCache
  }) {
    const meshRef = useRef<InstancedMesh>(null)
    const first = batch.rings[0]!
    const geometry = geometries.getRingGeometry(first.majorRadius, first.minorRadius)
    const matrices = useMemo(() => {
      const scale = new Vector3().setScalar(UU_TO_SCENE)
      return batch.rings.map((ring) => {
        const { position, orientation } = nativeTransformToThree(ring.transform)
        return new Matrix4().compose(
          new Vector3(...position),
          new Quaternion(...orientation.quaternion),
          scale,
        )
      })
    }, [batch])

    useLayoutEffect(() => {
      const mesh = meshRef.current
      if (!mesh) return
      const color = new Color()
      let count = 0
      for (let index = 0; index < batch.rings.length; index += 1) {
        const ring = batch.rings[index]!
        const status = statuses.get(ring.id) ?? 'unknown'
        if (status === 'next' || status === 'next-requires-orientation') continue
        mesh.setMatrixAt(count, matrices[index]!)
        mesh.setColorAt(count, color.set(RING_STYLE[status].color))
        count += 1
      }
      mesh.count = count
      mesh.visible = count > 0
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      // InstancedMesh culls using the combined bounds, not per-instance bounds. Rebuild whenever
      // its active prefix changes so regular and reflection-camera frustum culling remain correct.
      if (count > 0) mesh.computeBoundingSphere()
    }, [batch, matrices, statuses])

    return (
      <instancedMesh ref={meshRef} args={[geometry, undefined, batch.rings.length]}>
        <meshStandardMaterial
          color="#ffffff"
          metalness={0}
          roughness={0.8}
          envMapIntensity={0.1}
          side={DoubleSide}
        />
      </instancedMesh>
    )
  },
  (previous, next) =>
    previous.geometries === next.geometries &&
    previous.batch === next.batch &&
    previous.batch.rings.every(
      (ring) => previous.statuses.get(ring.id) === next.statuses.get(ring.id),
    ),
)

/** Visual-only. The physics registration and the JSON schema remain independent. Memoization
 * prevents the course's frequent telemetry/timer updates from traversing the static scene graph. */
export const NativeMapRenderer = memo(function NativeMapRenderer({
  map,
  checkpointsPassed,
}: NativeMapRendererProps) {
  // Recreate the geometry cache when the selected map changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geometries = useMemo(() => new NativeMapGeometryCache(), [map])
  useEffect(() => () => geometries.dispose(), [geometries])
  const showTriggerVolumes = useSettingsStore((s) => s.showTriggerVolumes)
  const { batches, individualComponents } = useMemo(() => buildNativeRingBatches(map), [map])
  const ringStatusByComponentId = useMemo(
    () => buildCheckpointStatusByRingId(map, checkpointsPassed),
    [map, checkpointsPassed],
  )
  const highlightedRings = useMemo(
    () =>
      batches.flatMap((batch) =>
        batch.rings.filter((ring) => {
          const status = ringStatusByComponentId.get(ring.id)
          return status === 'next' || status === 'next-requires-orientation'
        }),
      ),
    [batches, ringStatusByComponentId],
  )

  // Preserve the existing diagnostic for unsupported authored scale, without logging on telemetry updates.
  useLayoutEffect(() => {
    for (const batch of batches) {
      for (const ring of batch.rings) {
        if (ring.transform.scale?.some((s) => Math.abs(s - 1) > 1e-6)) {
          console.warn(
            `NativeMapRenderer: component "${ring.id}" has a non-default transform.scale, which is not supported.`,
          )
        }
      }
    }
  }, [batches])

  return (
    <group>
      {batches.map((batch) => (
        <RingBatchMesh
          key={`batch:${batch.key}`}
          batch={batch}
          geometries={geometries}
          statuses={ringStatusByComponentId}
        />
      ))}
      {highlightedRings.map((ring) => (
        <ComponentMesh
          key={ring.id}
          component={ring}
          geometries={geometries}
          ringStatus={ringStatusByComponentId.get(ring.id)!}
        />
      ))}
      {individualComponents.map((component) => {
        if (component.type === 'trigger-volume' && !showTriggerVolumes) return null
        return (
          <ComponentMesh
            key={component.id}
            component={component}
            geometries={geometries}
            ringStatus={ringStatusByComponentId.get(component.id) ?? 'unknown'}
          />
        )
      })}
    </group>
  )
})
