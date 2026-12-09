from pathlib import Path
import argparse,json
import numpy as np
from PIL import Image,ImageColor
ROOT=Path(__file__).resolve().parent
PARTS = {'body','hood','fenders','bumpers','side-skirts','roof-rails','spoiler','vents','rims'}
def generate(preset,output,size=None):
 im=Image.open(ROOT/'base-color.png').convert('RGB'); src=np.asarray(im).astype(np.float32)/255; out=src.copy(); hsv=np.asarray(im.convert('HSV')).astype(np.float32)/255; v=hsv[:,:,2];
 for name,color in preset.items():
  if name not in PARTS:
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
 p=argparse.ArgumentParser();p.add_argument('preset',nargs='?');p.add_argument('output',nargs='?');p.add_argument('--size',type=int);a=p.parse_args()
 if a.preset and a.output:generate(json.loads(Path(a.preset).read_text()),a.output,a.size)
