# Elfir's house in Caredbar, v2: the whole ground floor from the player's
# picture (front), the hanging sign sticks out of the wall and is seen
# face-on from the side (drawn into the free part of the side texture).
import sys, io, struct
sys.path.insert(0,'tools')
import numpy as np, cv2
from PIL import Image
from ddl import get
from mkwall import side_from_front, W, VP_X, VP_Y, H
OUT=sys.argv[1]
SRC='/mnt/user-data/uploads/d4ac1e5d-image.png'
pic=Image.open(SRC).convert('RGB')

FX0,FY0,FX1,FY1=18,17,983,662                       # front of the house in the picture
SIGN=(598,140,882,412)                               # the sign on the front

wall=Image.open(io.BytesIO(get('CAREW01A.PCX'))).convert('RGB').transpose(Image.FLIP_TOP_BOTTOM)
def front(with_sign):
    f=pic.crop((FX0,FY0,FX1,FY1))
    if not with_sign:
        a=np.asarray(f).copy()
        m=np.zeros(a.shape[:2],np.uint8)
        m[SIGN[1]-FY0:SIGN[3]-FY0, SIGN[0]-FX0:SIGN[2]-FX0]=255
        a=cv2.inpaint(a,m,9,cv2.INPAINT_TELEA)
        f=Image.fromarray(a)
    up=wall.copy()
    up.paste(f.resize((500,320),Image.LANCZOS),(0,430))
    return up
up=front(True)
up.save(OUT+'/_elfir_front_upright.png')

# the sign alone (black background in the picture), wall plate on the left
s=np.asarray(pic.crop((600,752,862,1008))).astype(int)
mask=s.sum(axis=2)>60
from scipy import ndimage
mask=ndimage.binary_opening(mask,iterations=1)
lab,n=ndimage.label(mask); sz=ndimage.sum(mask,lab,range(1,n+1))
mask=np.isin(lab,[i+1 for i,v in enumerate(sz) if v>200])
sign=Image.fromarray(np.dstack([s.astype(np.uint8),(mask*255).astype(np.uint8)]),'RGBA').transpose(Image.FLIP_LEFT_RIGHT)
ys,xs=np.where(np.asarray(sign)[:,:,3]>0)
sign=sign.crop((xs.min(),ys.min(),xs.max()+1,ys.max()+1))

# side: the wall without the flat sign, then the sign sticking out
side,m=side_from_front(front(False).transpose(Image.FLIP_TOP_BOTTOM))
side_up=Image.fromarray(side).transpose(Image.FLIP_TOP_BOTTOM)
mask_up=np.flipud(m).copy()
t=0.86                                              # where the plate sits along the wall
zr=VP_X/(VP_X-W); z=1+t*(zr-1); x0=int((1-1/z)/(1-1/zr)*W)
k=(VP_X-x0)/VP_X
top=VP_Y-VP_Y*k; bot=VP_Y+(H-VP_Y)*k
r_top=488                                           # upright row of the bar on the front
y_st=top+(749-r_top)/749*(bot-top); y_up=int(749-y_st)
sw=min(150-x0-1, int(sign.width*0.55*k)); sh=int(sign.height*sw/sign.width)
sg=sign.resize((sw,sh),Image.LANCZOS)
al=np.asarray(sg)[:,:,3]>128
side_up.paste(sg,(x0,y_up),Image.fromarray((al*255).astype(np.uint8)))
mask_up[y_up:y_up+sh, x0:x0+sw] |= al
print('sign at x',x0,'k',round(k,3),'size',sw,sh,'row',y_up)
side_up.save(OUT+'/_elfir_side_upright.png')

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
    if mask is not None:
        # sloping walls: 1 ends the row, 0 is a hole the row goes on after
        for y in range(idx.shape[0]):
            xs=np.where(mask[y])[0]
            last=xs.max() if len(xs) else -1
            row=idx[y]; holes=~mask[y]
            row[holes & (np.arange(idx.shape[1])<last)]=0
            row[np.arange(idx.shape[1])>last]=1
    p=q.getpalette()[:254*3]
    pal=[(172,0,0),(255,255,0)]+[tuple(p[i*3:i*3+3]) for i in range(254)]
    return idx, pal

idx,pal=indexed(up.transpose(Image.FLIP_TOP_BOTTOM))
write_pcx(OUT+'/ELFIRA.PCX', idx, pal)
sidx,spal=indexed(side_up.transpose(Image.FLIP_TOP_BOTTOM), np.flipud(mask_up))
write_pcx(OUT+'/ELFIRB.PCX', sidx, spal)
print('ok')
