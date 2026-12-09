import numpy as np, trimesh, math, json, struct
from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
from trimesh.visual.material import PBRMaterial
from trimesh.visual.texture import TextureVisuals
P=Path(__file__).parent
N=256; W=2048; H=1024
base=Image.new('RGB',(W,H),(42,48,57)); emit=Image.new('RGB',(W,H),(0,0,0)); mr=Image.new('RGB',(W,H),(255,145,160))
rng=np.random.default_rng(42)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',14)
small=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',9)
# Truncated icosahedron: original triangles become hexagons; vertices become pentagons.
ico=trimesh.creation.icosahedron(); V=ico.vertices; F=ico.faces
edges={}
for f in F:
 for a,b in zip(f,np.roll(f,-1)):
  for x,y in [(a,b),(b,a)]: edges[x,y]=(2*V[x]+V[y])/3
faces=[]
for i in range(len(V)):
 pts=np.array([p for (a,b),p in edges.items() if a==i]); faces.append(pts)
for a,b,c in F:
 faces.append(np.array([edges[a,b],edges[b,a],edges[b,c],edges[c,b],edges[c,a],edges[a,c]]))
def unit(v): return v/np.linalg.norm(v,axis=-1,keepdims=True)
def poly(n,r,angle=-math.pi/2): return [(128+r*math.cos(angle+2*math.pi*j/n),128+r*math.sin(angle+2*math.pi*j/n)) for j in range(n)]
def drawpoly(d,n,r,fill=None,outline=None,width=1):
 p=poly(n,r); d.polygon(p,fill=fill); 
 if outline: d.line(p+[p[0]],fill=outline,width=width,joint='curve')
verts=[]; uv=[]; tris=[]; groups=[]
for idx,raw in enumerate(faces):
 n=len(raw); normal=unit(raw.mean(0)); u=unit(raw[0]-normal*np.dot(raw[0],normal)); v=np.cross(normal,u)
 ang=np.arctan2(raw@v,raw@u); pts=raw[np.argsort(ang)]; center=pts.mean(0)
 # start vertex is arbitrary but orientation is outward, align texture polygon in same ordering
 # colors: light titanium hexagons, dark navy pentagons, asymmetrical orange spin markers
 dark=n==5; orange=idx in {1,8,19}; accent=(255,118,36) if orange else (76,182,204)
 color=np.array((57,68,82) if dark else (156,171,184));
 if orange: color=np.array((190,87,29))
 yy,xx=np.mgrid[0:N,0:N]; noise=rng.normal(0,1.3,(N,N)); brush=1.5*np.sin(yy*1.6)+0.8*np.sin(yy*.47); grad=(128-yy)*.045
 arr=np.clip(color+ (noise+brush+grad)[...,None],0,255).astype('uint8'); tile=Image.fromarray(arr); d=ImageDraw.Draw(tile); et=Image.new('RGB',(N,N)); ed=ImageDraw.Draw(et); mt=Image.new('RGB',(N,N),(255,126 if dark else 112,185 if dark else 170)); md=ImageDraw.Draw(mt)
 # perimeter machined rim and secondary edge groove
 for r,col,w in [(113,(28,34,41),6),(108,tuple(np.clip(color+42,0,255).astype(int)),3),(101,tuple(np.clip(color-32,0,255).astype(int)),2)]: drawpoly(d,n,r,outline=col,width=w)
 if dark:
  drawpoly(d,n,68,fill=(28,36,47),outline=(93,107,119),width=3)
  drawpoly(d,n,61,outline=(13,20,28),width=2)
  # luminous broken arcs on three sides of the central inset
  p=poly(n,54)
  for j in range(n):
   if (j+idx)%2==0:
    a=np.array(p[j]); b=np.array(p[(j+1)%n]); aa=tuple(a*.85+b*.15); bb=tuple(a*.15+b*.85)
    d.line([aa,bb],fill=accent,width=5); ed.line([aa,bb],fill=accent,width=5); md.line([aa,bb],fill=(255,90,25),width=5)
  # center small angular emblem
  d.line([(113,142),(128,111),(143,142),(135,142),(128,126),(121,142)],fill=(175,186,192),width=3)
 else:
  # recessed diagonal chevron feature and screw-like marks near corners
  d.polygon([(76,115),(111,80),(180,80),(168,91),(115,91),(84,122)],fill=tuple(np.clip(color-39,0,255).astype(int)))
  d.line([(86,119),(116,89),(168,89)],fill=tuple(np.clip(color+31,0,255).astype(int)),width=2)
  d.line([(95,150),(161,150),(174,137)],fill=tuple(np.clip(color-56,0,255).astype(int)),width=3)
  if orange or idx%4==0:
   d.line([(103,155),(155,155)],fill=accent,width=4); ed.line([(103,155),(155,155)],fill=accent,width=4); md.line([(103,155),(155,155)],fill=(255,80,20),width=4)
  d.text((128,128),'AD',font=font,anchor='mm',fill=tuple(np.clip(color-70,0,255).astype(int)))
  d.text((128,172),f'{idx+1:02d}',font=small,anchor='mm',fill=tuple(np.clip(color-57,0,255).astype(int)))
 for x,y in poly(n,88):
  d.ellipse((x-3,y-3,x+3,y+3),fill=(34,41,49),outline=tuple(np.clip(color+24,0,255).astype(int)),width=1)
 ox=(idx%8)*N; oy=(idx//8)*N; base.paste(tile,(ox,oy)); emit.paste(et,(ox,oy)); mr.paste(mt,(ox,oy))
 # panel surface follows sphere. Narrow seams via angular shrink; raised center and subtle bevel.
 # 5 samples per side, 4 concentric bands => ~6300 triangles across all panels.
 seg=4; perimeter=[]; tex=[]; tp=np.array(poly(n,115)); tp[:,0]=256-tp[:,0]
 for j in range(n):
  for s in range(seg):
   t=s/seg; perimeter.append(pts[j]*(1-t)+pts[(j+1)%n]*t); tex.append(tp[j]*(1-t)+tp[(j+1)%n]*t)
 perimeter=np.array(perimeter); tex=np.array(tex); k=len(perimeter); offset=len(verts)
 def add(pos,xy):
  verts.append(pos); uv.append(((ox+xy[0]+.5)/W,1-(oy+xy[1]+.5)/H))
 add(normal,np.array([128,128]));
 for rr,rad in [(.25,1),(.5,1),(.75,1),(.92,1),(.974,.992)]:
  for pp,tt in zip(perimeter,tex): add(unit(center+(pp-center)*rr)*rad,np.array([128,128])+(tt-128)*rr/.974)
 for j in range(k): tris.append((offset,offset+1+j,offset+1+(j+1)%k))
 for r in range(4):
  a=offset+1+r*k; b=a+k
  for j in range(k):
   jj=(j+1)%k; tris.extend([(a+j,b+j,b+jj),(a+j,b+jj,a+jj)])
# orientation check
vertices=np.array(verts); triangles=np.array(tris); bad=np.einsum('ij,ij->i',np.cross(vertices[triangles[:,1]]-vertices[triangles[:,0]],vertices[triangles[:,2]]-vertices[triangles[:,0]]),vertices[triangles[:,0]])<0; triangles[bad]=triangles[bad][:,[0,2,1]]
base.save(P/'skin-basecolor.png',optimize=True); emit.save(P/'skin-emissive.png',optimize=True); mr.save(P/'skin-metallic-roughness.png',optimize=True)
mat=PBRMaterial(name='AirDojo | Titanium Ember',baseColorTexture=base,metallicRoughnessTexture=mr,emissiveTexture=emit,emissiveFactor=[.75,.75,.75],metallicFactor=.65,roughnessFactor=.9,baseColorFactor=[255,255,255,255])
panels=trimesh.Trimesh(vertices=vertices,faces=triangles,vertex_normals=unit(vertices),visual=TextureVisuals(uv=np.array(uv),material=mat),process=False)
core=trimesh.creation.icosphere(subdivisions=3,radius=.984); core.visual=TextureVisuals(material=PBRMaterial(name='Graphite seam substrate',baseColorFactor=[28,34,42,255],metallicFactor=.35,roughnessFactor=.65));
scene=trimesh.Scene(); scene.add_geometry(core,node_name='Graphite core',geom_name='Graphite core'); scene.add_geometry(panels,node_name='Titanium panels',geom_name='Titanium panels')
(P/'scene.glb').write_bytes(scene.export(file_type='glb'))
print('triangles',len(triangles)+len(core.faces),'verts',len(vertices)+len(core.vertices),'size',(P/'scene.glb').stat().st_size,'bounds',scene.bounds)
# store preview data for rasterization
np.savez(P/'preview-data.npz',v=vertices,f=triangles,uv=np.array(uv),cv=core.vertices,cf=core.faces)
