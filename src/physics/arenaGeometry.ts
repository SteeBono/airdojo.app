/** Original procedural practice stadium, in RocketSim UU (X/Y horizontal, Z up).
 * All collision vertices and render vertices come from the same indexed surface. */
export const ARENA = {
  halfWidth: 4096, halfLength: 5120, height: 2044,
  cornerRadius: 800, floorRadius: 256, ceilingRadius: 384,
  goalHalfWidth: 893, goalHeight: 642, goalDepth: 880,
  curveSegments: 16, cornerSegments: 16,
} as const

type Point = readonly [number, number, number]
interface PerimeterPoint { x: number; y: number; goalStart?: boolean }

/** CCW, with explicit edges across the two goal mouths. Inset keeps corners tangent. */
function perimeter(inset: number): PerimeterPoint[] {
  const a = ARENA
  const r = a.cornerRadius - inset
  const result: PerimeterPoint[] = []
  for (let corner = 0; corner < 4; corner++) {
    const angle = corner * Math.PI / 2
    const cx = (corner === 0 || corner === 3 ? 1 : -1) * (a.halfWidth - a.cornerRadius)
    const cy = (corner < 2 ? 1 : -1) * (a.halfLength - a.cornerRadius)
    for (let i = 0; i <= a.cornerSegments; i++) {
      const t = angle + i * Math.PI / (2 * a.cornerSegments)
      result.push({ x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) })
    }
    if (corner === 0 || corner === 2) {
      const sign = corner === 0 ? 1 : -1
      result.push({ x: sign * a.goalHalfWidth, y: sign * (a.halfLength - inset), goalStart: true })
      result.push({ x: -sign * a.goalHalfWidth, y: sign * (a.halfLength - inset) })
    }
  }
  return result
}

export function buildArenaGeometry() {
  const a = ARENA
  const layers: { z: number; inset: number }[] = []
  for (let i = 0; i <= a.curveSegments; i++) {
    const t = i * Math.PI / (2 * a.curveSegments)
    layers.push({ z: a.floorRadius * (1 - Math.cos(t)), inset: a.floorRadius * (1 - Math.sin(t)) })
  }
  layers.push({ z: a.goalHeight, inset: 0 })
  for (let i = 0; i <= a.curveSegments; i++) {
    const t = i * Math.PI / (2 * a.curveSegments)
    layers.push({ z: a.height - a.ceilingRadius + a.ceilingRadius * Math.sin(t), inset: a.ceilingRadius * (1 - Math.cos(t)) })
  }
  const positions: number[] = []
  const indices: number[] = []
  const rings = layers.map(({z, inset}) => perimeter(inset).map(p => {
    const index = positions.length / 3
    positions.push(p.x, p.y, z)
    return { ...p, index }
  }))
  const quad = (a: number, b: number, c: number, d: number) => indices.push(a,b,c,a,c,d)
  for (let l = 0; l < rings.length - 1; l++) {
    const bottom = rings[l]!, top = rings[l+1]!
    for (let j = 0; j < bottom.length; j++) {
      const k = (j+1) % bottom.length
      if (bottom[j]!.goalStart && layers[l]!.z < a.goalHeight) continue
      // CCW perimeter: upward then along the edge faces inward.
      quad(bottom[j]!.index, top[j]!.index, top[k]!.index, bottom[k]!.index)
    }
  }
  const add = (p: Point) => { const i = positions.length / 3; positions.push(...p); return i }
  const ceiling = rings[rings.length-1]!
  const center = add([0,0,a.height])
  for (let j=0;j<ceiling.length;j++) indices.push(center,ceiling[(j+1)%ceiling.length]!.index,ceiling[j]!.index)
  // Goal tunnels: sides follow the ramp cutout, so there is no hole at the posts.
  // Oriented quads use the requested inward normal (also makes winding auditable).
  function surface(p: Point, q: Point, r: Point, s: Point, normal: Point) {
    const u = q.map((v,i)=>v-p[i]!)
    const v = r.map((v,i)=>v-p[i]!)
    const dot = (u[1]!*v[2]!-u[2]!*v[1]!)*normal[0]+(u[2]!*v[0]!-u[0]!*v[2]!)*normal[1]+(u[0]!*v[1]!-u[1]!*v[0]!)*normal[2]
    const ids = [add(p),add(q),add(r),add(s)] as const
    if(dot>0) quad(...ids); else quad(ids[0],ids[3],ids[2],ids[1])
  }
  for (const sign of [-1,1]) {
    const back = sign*(a.halfLength+a.goalDepth)
    for (const side of [-1,1]) {
      const x = side*a.goalHalfWidth
      for (let l=0;l<layers.length-1;l++) {
        const lo=layers[l]!, hi=layers[l+1]!
        if(lo.z>=a.goalHeight) break
        surface([x,sign*(a.halfLength-lo.inset),lo.z],[x,back,lo.z],[x,back,hi.z],[x,sign*(a.halfLength-hi.inset),hi.z],[-side,0,0])
      }
    }
    const w=a.goalHalfWidth,h=a.goalHeight,y=sign*a.halfLength
    surface([-w,back,0],[w,back,0],[w,back,h],[-w,back,h],[0,-sign,0])
    surface([-w,y,h],[w,y,h],[w,back,h],[-w,back,h],[0,0,-1])
  }
  return { positions, indices }
}
