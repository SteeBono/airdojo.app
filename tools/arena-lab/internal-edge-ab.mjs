// Run from the repository root, after npm install. Uses the locally installed TypeScript.
// Compare the SAME rebuilt WASM with edge-map off/on, same geometry and input.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
const args=process.argv.slice(2)
const baselineOnly=args.includes('--baseline-only')
const outArg=args.find(a=>a.startsWith('--out='))
const out=outArg?.slice(6)??'internal-edge-ab.json'
const root=process.cwd(), tmp=fs.mkdtempSync(path.join(os.tmpdir(),'airdojo-edge-ab-'))
try {
  for(const name of ['arenaGeometryV2','arenaPhysicsGeometry']) {
    const source=fs.readFileSync(path.join(root,'src/physics',`${name}.ts`),'utf8')
    const result=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
    fs.writeFileSync(path.join(tmp,`${name}.js`),result.outputText)
  }
  const require=createRequire(path.join(tmp,'run.cjs'))
  const {buildArenaGeometryV2}=require('./arenaGeometryV2.js')
  const {buildArenaCollisionGeometryV3}=require('./arenaPhysicsGeometry.js')
  const factory=(await import(pathToFileURL(path.join(root,'src/physics/wasm/rocketSim.mjs')).href)).default
  const mod=await factory(), I=[1,0,0,0,1,0,0,0,1]
  const variants=[{name:'V2',planes:false,mesh:buildArenaGeometryV2()},{name:'V3',planes:true,mesh:buildArenaCollisionGeometryV3()}]
  const scenarios=[]
  const make=(region,x,y,nx,ny)=>{
    for(const angle of [-25,0,25])for(const boost of [false,true]){
      const a=angle*Math.PI/180, c=Math.cos(a),s=Math.sin(a), dx=nx*c-ny*s,dy=ny*c+nx*s
      const px=x-850*dx/c,py=y-850*dy/c
      if(region==='back'&&(Math.abs(px)<1050||Math.abs(px)>2500))continue
      scenarios.push({region,x,y,nx,ny,angle,boost,speed:2300,px,py,dx,dy})
    }
  }
  for(const side of [-1,1]){
    for(const along of [-1400,0,1400])make('side',side*4096,along,side,0)
    for(const along of [-1800,1800])make('back',along,side*5120,0,side)
    for(const sx of [-1,1])make('corner',sx*3520,side*4544,sx*Math.SQRT1_2,side*Math.SQRT1_2)
  }
  const rows=[]
  for(const v of variants)for(const edges of baselineOnly?[false]:[false,true]){
    for(const q of scenarios){
      const w=new mod.PhysicsWorld(120,false,-4500,-6300,-500,4500,6300,2500,v.planes,4096,2048)
      try {
        w.setBallEnabled(false)
        if(edges && typeof w.setTriangleMeshInternalEdges!=='function')throw Error('Rebuild WASM first, or run with --baseline-only')
        const m=v.mesh
        w.ensureScratchFloats(m.positions.length+m.indices.length)
        const scratch=new Float32Array(mod.HEAPF32.buffer,w.getScratchPtr(),m.positions.length+m.indices.length)
        scratch.set(m.positions); scratch.set(m.indices,m.positions.length)
        const begin=performance.now()
        let shape
        if(edges)w.setTriangleMeshInternalEdges(true)
        try{shape=w.addShapeTriangleMesh(m.positions.length,m.indices.length,0,0,0,...I)}finally{if(edges)w.setTriangleMeshInternalEdges(false)}
        if(shape<0||w.addStaticBody(shape,0,0,0,...I,.6,.3)<0)throw Error('mesh registration failed')
        const buildMs=performance.now()-begin
        const car=w.spawnCarOctane()
        w.setCarState(car,q.px,q.py,17.03,q.dx,q.dy,0,-q.dy,q.dx,0,0,0,1,q.dx*q.speed,q.dy*q.speed,0,0,0,0,100)
        w.setInfiniteBoost(q.boost)
        let previous=q.speed, entered=false, entrySupersonic=false, entrySpeed=null, reached=null, loss=0, lossTick=null
        for(let tick=0;tick<300;tick++){
          w.setCarControls(car,1,0,0,0,0,false,q.boost,false); w.step(1)
          const o=w.getTelemetryPtr()/4+car*w.getTelemetryFloatsPerCar(), b=mod.HEAPF32
          const speed=Math.hypot(b[o+12],b[o+13],b[o+14])
          if(!Number.isFinite(speed))throw Error('non-finite telemetry')
          const distance=(b[o]-q.x)*q.nx+(b[o+1]-q.y)*q.ny
          if(!entered&&distance>-400){entered=true; entrySpeed=speed; entrySupersonic=b[o+20]>.5}
          if(entered&&b[o+2]<500&&previous-speed>loss){loss=previous-speed;lossTick=tick}
          previous=speed
          if(b[o+2]>500&&b[o+9]*q.nx+b[o+10]*q.ny<-.8&&b[o+18]>.5){reached=tick;break}
        }
        rows.push({...q,variant:v.name,edges,entered,entrySupersonic,entrySpeed,reached,loss,lossTick,buildMs})
      }finally{w.delete()}
    }
    console.log(v.name,edges?'edges ON':'edges OFF','done')
  }
  const summary=[]
  for(const v of variants)for(const edges of baselineOnly?[false]:[false,true])for(const region of ['side','back','corner']){
    const all=rows.filter(r=>r.variant===v.name&&r.edges===edges&&r.region===region)
    const eligible=all.filter(r=>r.entrySupersonic)
    const loss=eligible.map(r=>r.loss).sort((a,b)=>a-b)
    summary.push({variant:v.name,edges,region,total:all.length,supersonic:eligible.length,heavyLoss:eligible.filter(r=>r.loss>300).length,notClimbed:eligible.filter(r=>r.reached===null).length,medianLoss:loss.length?(loss[Math.floor((loss.length-1)/2)]+loss[Math.ceil((loss.length-1)/2)])/2:null,medianBuildMs:all.map(r=>r.buildMs).sort((a,b)=>a-b)[Math.floor(all.length/2)]})
  }
  // Matched cohort: only scenarios entering supersonic in BOTH states of the same geometry.
  const paired=[]
  if(!baselineOnly)for(const v of variants)for(const region of ['side','back','corner']){
    const off=rows.filter(r=>r.variant===v.name&&!r.edges&&r.region===region), on=rows.filter(r=>r.variant===v.name&&r.edges&&r.region===region)
    const both=off.map((r,i)=>[r,on[i]]).filter(([a,b])=>a.entrySupersonic&&b?.entrySupersonic)
    paired.push({variant:v.name,region,matched:both.length,heavyOff:both.filter(([a])=>a.loss>300).length,heavyOn:both.filter(([,b])=>b.loss>300).length,notClimbedOff:both.filter(([a])=>a.reached===null).length,notClimbedOn:both.filter(([,b])=>b.reached===null).length})
  }
  console.table(summary);if(paired.length)console.table(paired)
  fs.writeFileSync(out,JSON.stringify({summary,paired,rows},null,2))
  console.log('Saved',out)
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
