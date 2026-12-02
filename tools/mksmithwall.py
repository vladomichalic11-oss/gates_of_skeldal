import sys, io, struct
sys.path.insert(0,'/home/claude/tools')
import numpy as np
from PIL import Image
from scipy import ndimage
from ddl import get
from mkwall import side_from_front
OUT=sys.argv[1]
U='/mnt/user-data/uploads/'

# original wall (stored upside down: row 0 = floor) -> upright
orig=Image.open(io.BytesIO(get('CAREW01A.PCX'))).convert('RGB').transpose(Image.FLIP_TOP_BOTTOM)
up=orig.copy()                                   # 500x750 upright, ground floor = rows 430..749

# the facade from the player's picture, without the cobblestones
fac=Image.open(U+'e96a63ac-image.png').convert('RGB')
fac=fac.crop((0,0,1536,905)).resize((500,320),Image.LANCZOS)
up.paste(fac,(0,430))

# hanging sign: board, chains and arm without the grey background and the post
sg=Image.open(U+'8e0c1842-image.png').convert('RGB')
a=np.asarray(sg).astype(int)
bg=np.array([150,150,150])
grey=(np.abs(a-a[5,5]).sum(axis=2)<60)
mask=~grey
mask[:, 1190:]=False                             # the post and the stones
mask=ndimage.binary_opening(mask,iterations=2)
lab,n=ndimage.label(mask); sizes=ndimage.sum(mask,lab,range(1,n+1))
keep=np.isin(lab,[i+1 for i,s in enumerate(sizes) if s>2000])
ys,xs=np.where(keep)
box=(xs.min(),ys.min(),xs.max()+1,ys.max()+1)
rgba=np.dstack([a.astype(np.uint8),(keep*255).astype(np.uint8)])
sign=Image.fromarray(rgba,'RGBA').crop(box)
sw=200; sh=round(sign.height*sw/sign.width)
sign=sign.resize((sw,sh),Image.LANCZOS)
up.paste(sign,(500-sw-6,430-sh+40),sign)        # hangs over the top of the ground floor
up.save(OUT+'/_kovac_front_upright.png')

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
write_pcx(OUT+'/KOVACA.PCX', idx, pal)
side,m=side_from_front(stored)
sidx,spal=indexed(Image.fromarray(side), m)
write_pcx(OUT+'/KOVACB.PCX', sidx, spal)
Image.fromarray(side).transpose(Image.FLIP_TOP_BOTTOM).save(OUT+'/_kovac_side_upright.png')
print('ok')
