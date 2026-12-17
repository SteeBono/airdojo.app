import { BufferGeometry, Float32BufferAttribute } from 'three'
import { ARENA, buildArenaVisualFloor } from '@/physics/arenaGeometry'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { buildAlignedArenaShell, splitAlignedArenaShell } from './arenaVisualAlignment'
import { ARENA_VISUAL } from './arenaVisual'
import { buildArenaPatternAttributes } from './arenaPatterns'
import {
  arenaSurfaceLayout,
  claddingFloor,
  arenaFieldMarkings,
  unwrapSurfaceUV,
  type ArenaSurfaceLayout,
} from './arenaSurfaceLayout'

const a = ARENA
const layout = arenaSurfaceLayout(a)
const u = (value: number) => value * UU_TO_SCENE

/** Wrap U at the goal centre without stretching a cell across the arena.
 * Only seam vertices are duplicated; computed shared normals are preserved. */
function surfaceGeometry(
  g: BufferGeometry,
  positions: number[],
  surface: ArenaSurfaceLayout,
  pattern?: Float32Array,
) {
  const { uv, indices, duplicates } = unwrapSurfaceUV(
    { positions, indices: Array.from(g.getIndex()!.array) },
    surface,
  )
  for (const name of ['position', 'normal']) {
    const attribute = g.getAttribute(name),
      data = Array.from(attribute.array)
    for (const id of duplicates)
      data.push(attribute.getX(id), attribute.getY(id), attribute.getZ(id))
    g.setAttribute(name, new Float32BufferAttribute(data, 3))
  }
  if (pattern) {
    const values = Array.from(pattern)
    for (const id of duplicates)
      values.push(pattern[id * 3]!, pattern[id * 3 + 1]!, pattern[id * 3 + 2]!)
    g.setAttribute('adPatternUV', new Float32BufferAttribute(values, 3))
  }
  g.setAttribute('adSurfaceUV', new Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  return g
}

function buildShell(): BufferGeometry {
  const shell = buildAlignedArenaShell()
  const split = splitAlignedArenaShell(shell)
  const vertices = new Float32Array(split.positions.length)
  for (let i = 0; i < split.positions.length; i += 3) {
    const x = split.positions[i]!,
      y = split.positions[i + 1]!,
      z = split.positions[i + 2]!
    vertices.set([u(x), u(z), -u(y)], i)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  g.setIndex(split.indices)
  g.computeVertexNormals()
  for (const group of split.groups)
    if (group.count) g.addGroup(group.start, group.count, group.materialIndex)
  const pattern = buildArenaPatternAttributes(split, layout.cell(ARENA_VISUAL.glassCellUU))
  return surfaceGeometry(g, split.positions, layout, pattern)
}

function buildFloor(): BufferGeometry {
  const source = buildArenaVisualFloor()
  const floor = claddingFloor(source, layout)
  const vertices = new Float32Array(floor.positions.length)
  for (let i = 0; i < floor.positions.length; i += 3) {
    vertices.set(
      [u(floor.positions[i]!), u(floor.positions[i + 2]!), -u(floor.positions[i + 1]!)],
      i,
    )
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  g.setIndex(floor.indices)
  g.computeVertexNormals()
  for (const group of floor.groups) g.addGroup(group.start, group.count, group.materialIndex)
  return surfaceGeometry(g, floor.positions, layout)
}

function buildMarkings(): BufferGeometry {
  const mesh = arenaFieldMarkings(a, layout),
    g = new BufferGeometry()
  const vertices = new Float32Array(mesh.positions.length)
  for (let i = 0; i < vertices.length; i += 3)
    vertices.set([u(mesh.positions[i]!), 0, -u(mesh.positions[i + 1]!)], i)
  g.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  g.setIndex(mesh.indices)
  g.computeVertexNormals()
  return g
}

interface ArenaTemplates {
  shell: BufferGeometry
  floor: BufferGeometry
  markings: BufferGeometry
}

let templates: ArenaTemplates | undefined

/** CPU-only templates; never mounted or disposed by a scene. */
export function prewarmArenaRenderGeometry(): void {
  templates ??= { shell: buildShell(), floor: buildFloor(), markings: buildMarkings() }
}

/** Each arena instance owns its GPU geometry and can dispose it independently. */
export function createArenaRenderGeometry(): ArenaTemplates {
  prewarmArenaRenderGeometry()
  return {
    shell: templates!.shell.clone(),
    floor: templates!.floor.clone(),
    markings: templates!.markings.clone(),
  }
}
