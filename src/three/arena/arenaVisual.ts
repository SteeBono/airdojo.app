import type { ArenaMesh } from '@/physics/arenaGeometryV2'

/** Visual settings in RocketSim UU. No physics code consumes these. */
export const ARENA_VISUAL = {
  glassCellUU: 320, netCellUU: 125, lineUU: 8, glassAlpha: 0.045, gridAlpha: 0.38,
  ceilingAlpha: 0.025, netAlpha: 0.58, lineWidthUU: 24, centerRadiusUU: 862,
  stadiumSegments: 64, stadiumRows: 10,
  bankTopUU: 256, bankPanelUU: 320, bankRivetRadiusUU: 8,
  bankFootprintUU: 300, fieldLineInsetUU: 340,
  goalAreaHalfWidthUU: 1560, goalAreaDepthUU: 1050,
} as const

/** Local to Arena Visual V3.3; false restores the V3.2 sky and canopy. */
export const OPEN_ROOF_VISUAL = {
  enabled: true,
  showClouds: true,
  skyZenith: '#438ac7',
  skyMid: '#76b4e4',
  skyHorizon: '#b5d3e6',
  skyBelow: '#748c9e',
  cloudLight: '#edf3f7',
  cloudShadow: '#aabfce',
  cloudOpacity: 0.62,
  cloudScale: 3.2,
  ceilingGuideAlpha: 0.18,
  ceilingGuideColor: '#48647b',
  ceilingGuideLineUU: 6,
  ringHeightAboveCeilingUU: 350,
  ringWidthUU: 300,
} as const

export interface VisualBounds {
  halfWidth: number; halfLength: number; height: number; floorRadius: number
  goalHalfWidth: number; goalHeight: number; goalDepth: number
}

/** Keep the original triangles, merely reorder indices into material groups.
 * 0: banks, 1: glass, 2: ceiling, 3/4: goal net (blue/orange). */
export function splitArenaShell({ positions, indices }: ArenaMesh, a: VisualBounds) {
  const groups = Array.from({ length: 5 }, () => [] as number[])
  for (let i=0; i<indices.length; i+=3) {
    const ids = [indices[i]!, indices[i+1]!, indices[i+2]!]
    const p = ids.map(j => [positions[j*3]!, positions[j*3+1]!, positions[j*3+2]!] as const)
    const inGoal = p.every(([x,y,z]) => Math.abs(x) <= a.goalHalfWidth+.01 && Math.abs(y) >= a.halfLength-a.floorRadius-.01 && z<=a.goalHeight+.01)
    const ceiling = p.every(([, ,z]) => z >= a.height-.01)
    const bank = p.every(([, ,z]) => z <= a.floorRadius+.01)
    const material = inGoal ? (p[0]![1]<0 ? 3 : 4) : ceiling ? 2 : bank ? 0 : 1
    groups[material]!.push(...ids)
  }
  const ordered: number[] = []
  const ranges = groups.map((g, materialIndex) => {
    const start = ordered.length
    for (const id of g) ordered.push(id)
    return { start, count:g.length, materialIndex }
  })
  return { indices: ordered, groups: ranges }
}


/** Keep the physical curvature untouched; clip the render material boundary
 * at a constant world height. Shared intersection indices prevent cracks. */
export function splitArenaShellAtBank(mesh: ArenaMesh, a: VisualBounds, height: number = ARENA_VISUAL.bankTopUU) {
  const positions = [...mesh.positions]
  // The analytical quarter-circle endpoint may be 256 minus one ULP.
  for(let i=2;i<positions.length;i+=3) if(Math.abs(positions[i]!-height)<1e-6) positions[i]=height
  const classified = splitArenaShell(mesh, a)
  const groups = Array.from({length: 5}, () => [] as number[])
  const cuts = new Map<string, number>()
  const z = (i: number) => positions[i*3+2]!
  const intersect = (i: number, j: number) => {
    if(z(i)===height) return i
    if(z(j)===height) return j
    const key=`${Math.min(i,j)},${Math.max(i,j)}`
    const existing=cuts.get(key)
    if(existing!==undefined) return existing
    const t=(height-z(i))/(z(j)-z(i)), id=positions.length/3
    positions.push(positions[i*3]!+(positions[j*3]!-positions[i*3]!)*t,
      positions[i*3+1]!+(positions[j*3+1]!-positions[i*3+1]!)*t,height)
    cuts.set(key,id)
    return id
  }
  const emit = (ids:number[], material:number) => {
    const polygon=ids.filter((id,i)=>id!==ids[(i+ids.length-1)%ids.length])
    for(let i=1;i<polygon.length-1;i++) groups[material]!.push(polygon[0]!,polygon[i]!,polygon[i+1]!)
  }
  const clip = (ids:number[], below:boolean) => {
    const out:number[]=[]
    const inside=(id:number)=>below?z(id)<=height:z(id)>=height
    for(let i=0;i<ids.length;i++) {
      const p=ids[i]!,q=ids[(i+1)%ids.length]!,ip=inside(p),iq=inside(q)
      if(ip) out.push(p)
      if(ip!==iq) out.push(intersect(p,q))
    }
    return out
  }
  for(const g of classified.groups) for(let i=g.start;i<g.start+g.count;i+=3) {
    const ids=classified.indices.slice(i,i+3)
    if(g.materialIndex>=2) { groups[g.materialIndex]!.push(...ids); continue }
    if(ids.every(id=>z(id)<=height)) groups[0]!.push(...ids)
    else if(ids.every(id=>z(id)>=height)) groups[1]!.push(...ids)
    else { emit(clip(ids,true),0); emit(clip(ids,false),1) }
  }
  const indices:number[]=[]
  const ranges=groups.map((g,materialIndex)=>{
    const start=indices.length
    for(const id of g) indices.push(id)
    return {start,count:g.length,materialIndex}
  })
  return {positions,indices,groups:ranges}
}

export const STADIUM_COLORS = {
  blueSeats: ['#185aa5','#164281'], orangeSeats: ['#bd561d','#94401a'],
  blueRisers: ['#153c69','#102f50'], orangeRisers: ['#773a22','#542b22'],
  blueLed: '#36bfff', orangeLed: '#ff9a44',
} as const

type Point = readonly [number,number,number]
type Ring = { x: number; z: number; h: number }
export interface StadiumBand { from: Ring; to: Ring; color: string; luminous?: boolean; blue?: string; orange?: string }
/** Superellipse bowl, with all rings outside the rectangular playing envelope. */
export function stadiumBands(a: VisualBounds, rows: number = ARENA_VISUAL.stadiumRows, openRoof: boolean = OPEN_ROOF_VISUAL.enabled): StadiumBand[] {
  const r = (x:number,z:number,h:number):Ring => ({ x:a.halfWidth+x, z:a.halfLength+z, h })
  const bands: StadiumBand[] = []
  const add = (from:Ring,to:Ring,color:string,luminous=false,blue?:string,orange?:string) => bands.push({from,to,color,luminous,...(blue===undefined?{}:{blue}),...(orange===undefined?{}:{orange})})
  let inner = r(1100,2300,-40)
  add(r(900,1900,-40),inner,'#172631')
  add(inner,r(1100,2300,160),'#233642'); inner=r(1100,2300,160)
  for (let i=0;i<rows;i++) {
    const tread=r(1100+(i+1)*200,2300+(i+1)*200,160+i*145)
    const riser={...tread,h:tread.h+145}
    add(inner,tread,'#344654',false,STADIUM_COLORS.blueSeats[i%2],STADIUM_COLORS.orangeSeats[i%2])
    add(tread,riser,'#263542',false,STADIUM_COLORS.blueRisers[i%2],STADIUM_COLORS.orangeRisers[i%2])
    inner=riser
  }
  const outer={...inner,x:inner.x+500,z:inner.z+500}
  add(inner,outer,'#263745')
  const fascia={...outer,h:outer.h+240}
  add(outer,fascia,'#142733')
  const ribbon={...fascia,h:fascia.h+55}
  add(fascia,ribbon,'#7db6cb',true,STADIUM_COLORS.blueLed,STADIUM_COLORS.orangeLed)
  const roofOuter={...ribbon,h:openRoof
    ? Math.max(a.height+OPEN_ROOF_VISUAL.ringHeightAboveCeilingUU,ribbon.h+320)
    : Math.max(a.height+850,ribbon.h+600)}
  add(ribbon,roofOuter,'#1d303e')
  // Open sky: replace the wide canopy by a narrow structural coping.
  const roofInner=openRoof
    ? {x:roofOuter.x-OPEN_ROOF_VISUAL.ringWidthUU,z:roofOuter.z-OPEN_ROOF_VISUAL.ringWidthUU,h:roofOuter.h-100}
    : r(1450,2650,roofOuter.h-100)
  add(roofOuter,roofInner,'#334958')
  add(roofInner,{...roofInner,h:roofInner.h-45},'#c2deeb',true,STADIUM_COLORS.blueLed,STADIUM_COLORS.orangeLed)
  return bands
}
export function stadiumRingPoint(r:Ring,t:number):Point {
  const c=Math.cos(t),s=Math.sin(t)
  return [r.x*Math.sign(c)*Math.sqrt(Math.abs(c)),r.h,r.z*Math.sign(s)*Math.sqrt(Math.abs(s))]
}

/** Three world Z is -RocketSim Y: the positive Z end is the blue goal. */
export function stadiumBandColor(band:StadiumBand, angle:number) {
  return (Math.sin(angle)>=0?band.blue:band.orange) ?? band.color
}
