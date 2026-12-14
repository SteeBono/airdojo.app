#!/usr/bin/env python3
"""Private geometry comparison. Produces aggregate measurements, not meshes. Requires numpy."""
import argparse,json,re,struct,zipfile,math,subprocess,tempfile,pathlib
import numpy as np

def load_ref(path):
    if path.suffix=='.zip':
        tris=[]
        with zipfile.ZipFile(path) as z:
            for i in range(16):
                b=z.read(f'assets/collision/arena/mesh_{i}.cmf')
                n,v=struct.unpack_from('<II',b); assert len(b)==8+12*(n+v)
                f=np.frombuffer(b,'<u4',n*3,8).reshape(-1,3)
                p=np.frombuffer(b,'<f4',v*3,8+n*12).reshape(-1,3).astype(float)*50
                tris.append(p[f])
        return np.concatenate(tris),'SIGVA CMF (UU)'
    s=path.read_text(); m=re.search(r'mesh_data\s*\[\s*\]\s*=\s*\{(.*?)\}',s,re.S)
    if not m: raise ValueError('mesh_data array missing')
    u=np.array([int(x,16) for x in re.findall(r'0x[0-9a-fA-F]+',m[1])],dtype='<u4')
    if len(u)!=8028*9: raise ValueError(f'Unexpected coordinate count {len(u)} (expected {8028*9})')
    return u.view('<f4').astype(float).reshape(-1,3,3),'Predictdator mesh.cpp (UU)'

def native_planes():
    q=[[(4096,-6500,-100),(4096,6500,-100),(4096,6500,2200),(4096,-6500,2200)], [(-4096,-6500,-100),(-4096,6500,-100),(-4096,6500,2200),(-4096,-6500,2200)], [(-4500,-6500,2048),(4500,-6500,2048),(4500,6500,2048),(-4500,6500,2048)], [(-4500,-6500,0),(4500,-6500,0),(4500,6500,0),(-4500,6500,0)]]
    return np.array([[p[0],p[1],p[2]] for p in q]+[[p[0],p[2],p[3]] for p in q],float)

def load_arena(root):
    root=root.resolve(); tsc=root/'node_modules/typescript/bin/tsc'
    cmd=['node',str(tsc)] if tsc.exists() else ['tsc']
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(cmd+['--strict','--skipLibCheck','--target','ES2022','--module','commonjs','--outDir',d,str(root/'src/physics/arenaPhysicsGeometry.ts'),str(root/'src/physics/arenaGeometry.ts')],cwd=d,check=True)
        output=subprocess.check_output(['node','-e',"console.log(JSON.stringify(require(process.argv[1]).buildArenaCollisionGeometry()))",str(pathlib.Path(d)/'arenaPhysicsGeometry.js')],cwd=d)
    m=json.loads(output);return np.array(m['positions']).reshape(-1,3)[np.array(m['indices']).reshape(-1,3)]

class Mesh:
    def __init__(self,t):
        self.t=t;self.e=t[:,1]-t[:,0]; self.f=t[:,2]-t[:,0]; n=np.cross(self.e,self.f); self.n=n/np.maximum(np.linalg.norm(n,axis=1)[:,None],1e-20)
    def cast(self,o,d):
        # Double-sided closest positive hit; no assumptions about triangle winding.
        p=np.cross(d,self.f); det=np.einsum('ij,ij->i',self.e,p); ids=np.flatnonzero(abs(det)>1e-8)
        q0=o-self.t[ids,0]; inv=1/det[ids]; u=np.einsum('ij,ij->i',q0,p[ids])*inv; q=np.cross(q0,self.e[ids]);v=q@d*inv; dist=np.einsum('ij,ij->i',self.f[ids],q)*inv
        ok=(u>=-1e-7)&(v>=-1e-7)&(u+v<=1+1e-7)&(dist>1e-5)
        if not ok.any():return None
        j=np.argmin(np.where(ok,dist,np.inf));return float(dist[j]),self.n[ids[j]]

def main():
    p=argparse.ArgumentParser();p.add_argument('reference',type=pathlib.Path);p.add_argument('--root',type=pathlib.Path,default=pathlib.Path('.'));p.add_argument('--out',type=pathlib.Path,default=pathlib.Path('arena-shape-audit.json'));p.add_argument('--arena-json',type=pathlib.Path,help='Optional previously generated procedural mesh');a=p.parse_args()
    r,label=load_ref(a.reference)
    if a.arena_json:
        m=json.loads(a.arena_json.read_text());v=np.array(m['positions']).reshape(-1,3)[np.array(m['indices']).reshape(-1,3)]
    else:v=load_arena(a.root)
    # Compare playable envelope. Both get identical analytic planes; for Predictdator this is redundant if already included.
    planes=native_planes(); R=Mesh(np.concatenate([r,planes])); V=Mesh(np.concatenate([v,planes])); rows=[]
    def sample(zone,o,d,**extra):
        o=np.array(o,float);d=np.array(d,float); rr=R.cast(o,d);vv=V.cast(o,d)
        if rr is None or vv is None: rows.append(dict(zone=zone,miss=True,**extra));return
        delta=vv[0]-rr[0];angle=math.degrees(math.acos(np.clip(abs(rr[1]@vv[1]),0,1)))
        rows.append(dict(zone=zone,ref=rr[0],arena=vv[0],delta=delta,normalDeg=angle,**extra))
    zs=[5,20,50,100,150,200,250,350,500,630,650,800,1024,1280,1450,1536,1650,1800,1900,2000,2040]
    for z in zs:
        for deg in np.arange(0,90.01,1):
            theta=math.radians(deg); d=[math.cos(theta),math.sin(theta),0]
            # Regions classified by nominal plan boundaries (not by reference).
            zone='side' if deg<38 else 'corner' if deg<65 else 'backboard' if deg<81 else 'goal' if z<640 else 'backboard'
            sample(zone,[0,0,z],d,z=z,angle=float(deg))
    # Goal mouth and rear sections: ray origin inside field, parallel to Y, no side-wall influence.
    for x in [0,200,400,600,750,800,850,875,890,900,950,1000,1100,1250,1500,2000]:
        for z in [5,20,50,100,150,200,300,400,500,550,575,600,620,630,639,641,660,700]:
            sample('goal-section' if x<=900 else 'post-bank',[x,0,z],[0,1,0],x=x,z=z)
    # Vertical goal cross-section, starting within the central playable tunnel.
    for y in [5125,5200,5300,5344,5400,5480,5500,5550,5600,5700,5800,5900,5950,5980]:
        sample('goal-floor',[0,y,300],[0,0,-1],y=y,z=300)
        sample('goal-roof',[0,y,300],[0,0,1],y=y,z=300)
    summary={}
    for zone in sorted(set(x['zone'] for x in rows)):
        allrows=[x for x in rows if x['zone']==zone]; valid=[x for x in allrows if not x.get('miss')];d=np.array([x['delta'] for x in valid]);n=np.array([x['normalDeg'] for x in valid]);
        summary[zone]=dict(samples=len(valid),misses=len(allrows)-len(valid),mae=float(abs(d).mean()),median=float(np.median(abs(d))),p95=float(np.percentile(abs(d),95)),max=float(abs(d).max()),signedMean=float(d.mean()),normalMedian=float(np.median(n)),normalP95=float(np.percentile(n,95))) if len(d) else dict(samples=0,misses=len(allrows))
    out=dict(reference=label,referenceTriangles=len(r),arenaTriangles=len(v),referenceBounds=[r.min((0,1)).tolist(),r.max((0,1)).tolist()],arenaBounds=[v.min((0,1)).tolist(),v.max((0,1)).tolist()],summary=summary,rows=rows)
    a.out.write_text(json.dumps(out,indent=2)); print(json.dumps({k:v for k,v in out.items() if k!='rows'},indent=2))
if __name__=='__main__':main()
