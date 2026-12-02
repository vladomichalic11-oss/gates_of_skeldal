# Elfir's house in Caredbar: the original wall CAREW01A with its window,
# the old door replaced by the elven door, the hanging sign with the compass.
import sys, io, struct
sys.path.insert(0,'/home/claude/tools')
import numpy as np
from PIL import Image
from scipy import ndimage
from ddl import get
from mkwall import side_from_front
OUT=sys.argv[1]
U='/mnt/user-data/uploads/'

wall=Image.open(io.BytesIO(get('CAREW01A.PCX'))).convert('RGB').transpose(Image.FLIP_TOP_BOTTOM)
up=wall.copy()

# the elven door with its stone arch, over the place of the old door frame
door=Image.open(U+'54505343-image.png').convert('RGB')
dw,dh=228,274
door=door.resize((dw,dh),Image.LANCZOS)
# soft edge so the stones melt into the wall
mask=np.ones((dh,dw),np.float32)
for i in range(6):
    v=(i+1)/7
    mask[i,:]=np.minimum(mask[i,:],v); mask[:,i]=np.minimum(mask[:,i],v); mask[:,dw-1-i]=np.minimum(mask[:,dw-1-i],v)
up.paste(door,(140,750-dh),Image.fromarray((mask*255).astype(np.uint8)))

# hanging sign: drop the checkerboard background, mirror it so the
# bracket sits on the right post of the house
sg=Image.open(U+'eac39218-image.png').convert('RGB')
a=np.asarray(sg).astype(int)
mx=a.max(axis=2); mn=a.min(axis=2)
bg=(mx-mn<28)&(mn>170)
keep=~bg
keep=ndimage.binary_opening(keep,iterations=2)
holes=ndimage.binary_fill_holes(keep)&~keep
hl,hn=ndimage.label(holes); hs=ndimage.sum(holes,hl,range(1,hn+1))
keep|=np.isin(hl,[i+1 for i,s in enumerate(hs) if s<60])
lab,n=ndimage.label(keep); sizes=ndimage.sum(keep,lab,range(1,n+1))
keep=np.isin(lab,[i+1 for i,s in enumerate(sizes) if s>3000])
ys,xs=np.where(keep)
rgba=np.dstack([a.astype(np.uint8),(keep*255).astype(np.uint8)])
sign=Image.fromarray(rgba,'RGBA').crop((xs.min(),ys.min(),xs.max()+1,ys.max()+1)).transpose(Image.FLIP_LEFT_RIGHT)
sw=178; sh=round(sign.height*sw/sign.width)
sign=sign.resize((sw,sh),Image.LANCZOS)
al=np.asarray(sign)[:,:,3]; al=np.where(al>128,255,0).astype(np.uint8)
sign.putalpha(Image.fromarray(al))
up.paste(sign,(500-sw-2,446),sign)
up.save(OUT+'/_elfir_front_upright.png')

stored=up.transpose(Image.FLIP_TOP_BOTTOM)

def write_pcx(path, idx, pal):
    h,w=idx.shape; px=idx.astype(np.uint8).tobytes()
    hdr=bytearray(128)
    struct.pack_into('<BBBBHHHHHH',hdr,0,10,5,1,8,0,0,w-1,h-1,0,0)
    hdr[65]=1; struct.pack_into('<H',hdr,66,w)
    out=bytearray(hdr)
    for y in range(h):
        row=px[y*w:(y+1)*w]; x=0
        while x<w:
            c=row[x]; n=1
            while x+n<w and row[x+n]==c and n<63: n+=1
            if n>1 or c>=0xC0: out+=bytes([0xC0|n,c])
            else: out.append(c)
            x+=n
    out.append(12)
    for r,g,b in pal: out+=bytes([r,g,b])
    open(path,'wb').write(out)

def indexed(rgb, mask=None):
    q=Image.fromarray(np.asarray(rgb)).quantize(colors=254, method=Image.MEDIANCUT)
    idx=np.asarray(q).astype(int)+2
    if mask is not None: idx[~mask]=1
    p=q.getpalette()[:254*3]
    pal=[(172,0,0),(255,255,0)]+[tuple(p[i*3:i*3+3]) for i in range(254)]
    return idx, pal

idx,pal=indexed(stored)
write_pcx(OUT+'/ELFIRA.PCX', idx, pal)
side,m=side_from_front(stored)
sidx,spal=indexed(Image.fromarray(side), m)
write_pcx(OUT+'/ELFIRB.PCX', sidx, spal)
Image.fromarray(side).transpose(Image.FLIP_TOP_BOTTOM).save(OUT+'/_elfir_side_upright.png')
print('ok')
