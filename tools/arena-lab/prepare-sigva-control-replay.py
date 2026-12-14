import json,glob,numpy as np,os,sys
from scipy.spatial.transform import Rotation
M=np.array([[1,0,0],[0,0,-1],[0,1,0]])
res=[]
for p in sorted(glob.glob(os.path.join(sys.argv[1] if len(sys.argv)>1 else '.', 'sigva-*.json'))):
 if any(s in p for s in ['arena','callgraph','inventory']):continue
 try:d=json.load(open(p)); ss=d['samples']
 except:continue
 if not ss or 'gamepads' not in ss[0]:continue
 t=np.array([s['t'] for s in ss])/1000
 mats=np.array([s.get('carModel') or [0]*16 for s in ss]).reshape(-1,4,4).transpose(0,2,1)
 pos=mats[:,:3,3]; r=mats[:,:3,:3]; valid=np.abs(np.linalg.det(r)-1)<.01
 # frame matrix: SIGVA +X forward,+Y up,+Z right. native forward, right=up cross forward,up.
 a=np.array([s['gamepads'][0]['axes'][:2] if s.get('gamepads') and len(s['gamepads'][0]['axes'])>=2 else [0,0] for s in ss]); buttons=np.array([any((b['pressed'] or b['value']>.1) for ii,b in enumerate(s['gamepads'][0]['buttons']) if ii!=7) if s.get('gamepads') else True for s in ss]);
 last=-1
 for i in range(2,len(ss)-10):
  if t[i]-last<.25:continue
  j=np.searchsorted(t,t[i]+.10)
  if j>=len(ss) or t[j]-t[i]>.145:continue
  if not valid[i-2:j+1].all() or buttons[i-2:j+1].any():continue
  dt=np.diff(t[i-2:j+1]);
  if (dt<.006).any() or (dt>.05).any():continue
  if not ((pos[i-2:j+1,1]>2.5)&(pos[i-2:j+1,1]<15)&(np.abs(pos[i-2:j+1,0])<35)&(np.abs(pos[i-2:j+1,2])<45)).all():continue
  if np.linalg.norm(a[i])<.3 or np.max(np.linalg.norm(a[i:j+1]-a[i],axis=1))>.45:continue
  # estimate velocity, omega from previous two samples; reject stationary/stale frames and implausible velocity
  h=t[i]-t[i-2]; vel=(pos[i]-pos[i-2])/h; omega=Rotation.from_matrix(r[i]@r[i-2].T).as_rotvec()/h
  if np.linalg.norm(vel)>24 or np.linalg.norm(omega)>6.5:continue
  if np.linalg.norm(pos[i]-pos[i-1])<.00001:continue
  if np.linalg.norm(pos[j]-pos[i])/(t[j]-t[i])>24:continue
  # avoid ball contact
  if any(s.get('ballModel') and np.linalg.norm(np.array(s['ballModel'][12:15])-pos[k])<3 for k,s in enumerate(ss[i-2:j+1],i-2)):continue
  def basis(k):
   f=M@r[k,:,0];u=M@r[k,:,1];return np.column_stack([f,np.cross(u,f),u]).T.flatten().tolist()
  res.append(dict(file=os.path.basename(p),t=round(t[i],3),duration=t[j]-t[i],pos=(M@pos[i]*100).tolist(),vel=(M@vel*100).tolist(),omega=(M@omega).tolist(),basis=basis(i),target=basis(j),targetPos=(M@pos[j]*100).tolist(),axes=a[i:j+1].tolist(),throttle=[int(s['gamepads'][0]['buttons'][7]['pressed']) for s in ss[i:j+1]],times=(t[i:j+1]-t[i]).tolist()));last=t[i]
print('windows',len(res),'files',len(set(x['file'] for x in res)))
json.dump(res,open(sys.argv[2] if len(sys.argv)>2 else 'replay-windows.json','w'))
