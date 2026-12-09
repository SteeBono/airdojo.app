from pathlib import Path
import argparse,json
import numpy as np
from PIL import Image,ImageColor
ROOT=Path(__file__).resolve().parent
PARTS={'body':(35,72),'hood':(190,253),'fenders':(72,165),'bumpers':(253,290),'side-skirts':(290,330),'roof-rails':(165,190),'red-candidate':(330,360),'orange-candidate':(12,35)}
COLORS={'body':'#ffe32d','hood':'#245bcc','fenders':'#459a2d','bumpers':'#762ab3','side-skirts':'#c428ae','roof-rails':'#10cadf','red-candidate':'#fa1744','orange-candidate':'#ed8a38'}
def masks():
 im=Image.open(ROOT/'base-color.png').convert('RGB'); a=np.asarray(im.convert('HSV')).astype(float); h=a[:,:,0]*360/255;s=a[:,:,1]/255;v=a[:,:,2]/255
 ids=np.zeros((*h.shape,3),np.uint8)
 for name,(lo,hi) in PARTS.items():
  sel=(h>=lo)&(h<hi)
  if name=='red-candidate':sel|=h<12
  strength=np.clip((s-.12)/.15,0,1)*np.clip((v-.09)/.14,0,1)*sel
  m=np.uint8(np.round(strength*255)); Image.fromarray(m).save(ROOT/'masks'/f'{name}.png');ids[m>127]=ImageColor.getrgb(COLORS[name])
 Image.fromarray(ids).save(ROOT/'part-id.png')
def generate(preset,output,size=None):
 im=Image.open(ROOT/'base-color.png').convert('RGB'); src=np.asarray(im).astype(np.float32)/255; out=src.copy(); hsv=np.asarray(im.convert('HSV')).astype(np.float32)/255; v=hsv[:,:,2];
 for name,color in preset.items():
  if name not in PARTS and name != 'spoiler':
   raise ValueError(f'Unknown paintable part: {name}')
  m=np.asarray(Image.open(ROOT/'masks'/f'{name}.png').convert('L')).astype(np.float32)/255
  c=np.array(ImageColor.getrgb(color),dtype=np.float32)/255
  reference=np.percentile(v[m>.7],85) if np.any(m>.7) else 1
  shade=np.clip(v/max(reference,.1),0,1.15)
  target=np.clip(shade[:,:,None]*c,0,1);out=out*(1-m[:,:,None])+target*m[:,:,None]
 result=Image.fromarray(np.uint8(np.clip(out*255,0,255)))
 if size: result=result.resize((size,size),Image.Resampling.LANCZOS)
 result.save(output,**({'quality':92,'method':6} if str(output).endswith('.webp') else {}))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('preset',nargs='?');p.add_argument('output',nargs='?');p.add_argument('--size',type=int);p.add_argument('--build-masks',action='store_true');a=p.parse_args()
 if a.build_masks:masks()
 if a.preset and a.output:generate(json.loads(Path(a.preset).read_text()),a.output,a.size)
