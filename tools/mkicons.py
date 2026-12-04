# Builds the material assets for the web version from the source pictures:
#   icons 45x55 (inventory, 8-bit + RGB555 palette, IKONY library format)
#   floor pictures (PCX 8-bit, index 0 transparent)
from PIL import Image, ImageDraw
import numpy as np, struct, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from texlib import floor_picture
U='/mnt/user-data/uploads/'
Q='/home/claude/icons/'
ITEMS=[('Skret',U+'f88411d6-image.png'),('Stryga',U+'c34b48ff-image.png'),('Dryada',U+'c551c8fe-image.png'),('Apagh',U+'38812af3-image.png'),('Bruxa',U+'8108c44a-image.png'),('Duch',U+'458bac9f-image.png'),('Knecht',U+'df2d2805-image.png'),('Mnich',U+'dd6c36e2-image.png'),('Pirana',U+'fe8438a3-image.png'),('Element',U+'c8c5ecfe-image.png'),('Pavouk',U+'e30ccf12-image.png'),('Grifon',U+'296573df-image.png'),('Mag',U+'b6cfb0ad-image.png'),('Golem',U+'ea146dfb-image.png'),
('LedovyDrak',Q+'q_Ledovy.png'),('OhnivyMuz',Q+'q_Ohnivy_muz.png'),('Tworg',Q+'q_Tworg.png'),('OhnivyDrak',Q+'q_Ohnivy_drak.png')]
OUT=sys.argv[1]

def source(path, gray):
    a=np.asarray(Image.open(path).convert('RGBA')).astype(float)
    if gray:
        g=a[...,:3].mean(axis=2,keepdims=True); a[...,:3]=np.concatenate([g*0.95+20,g*0.97+20,g+22],axis=2)
    ys,xs=np.where(a[...,3]>60)
    return Image.fromarray(a.clip(0,255).astype('uint8'),'RGBA').crop((xs.min(),ys.min(),xs.max()+1,ys.max()+1))

def fit(img, W, H):
    s=min(W/img.width,H/img.height)
    sz=(max(1,round(img.width*s)),max(1,round(img.height*s)))
    return img.resize(sz,Image.LANCZOS)

def indexed(rgba, W, H):
    """RGBA -> (indices WxH with 0 = transparent, palette of 256 RGB)"""
    canvas=Image.new('RGBA',(W,H),(0,0,0,0))
    canvas.paste(rgba,((W-rgba.width)//2,(H-rgba.height)//2),rgba)
    a=np.asarray(canvas).astype(float)
    alpha=a[...,3]/255
    rgb=(a[...,:3]*alpha[...,None]).astype('uint8')        # blend soft edges to black
    opaque=alpha>0.25
    q=Image.fromarray(rgb).quantize(colors=255, method=Image.MEDIANCUT)
    idx=np.asarray(q).astype(int)+1
    idx[~opaque]=0
    pal=q.getpalette()[:255*3]
    pal=[(0,0,0)]+[tuple(pal[i*3:i*3+3]) for i in range(255)]
    pal+= [(0,0,0)]*(256-len(pal))
    return idx, pal

def write_pcx(path, img, pal):
    # PCX like the original files of the game: bytes per line = width (no padding)
    w,h=img.size; px=img.tobytes()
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

lib=bytearray()
floors=[]
sheet=Image.new('RGB',(9*110,2*140),(40,36,30)); d=ImageDraw.Draw(sheet)
for k,(name,path) in enumerate(ITEMS):
    src=source(path, name=='Pavouk')
    # inventory icon 45x55 (portrait)
    idx,pal=indexed(fit(src,43,53),45,55)
    lib+=struct.pack('<3H',45,55,8)
    lib+=struct.pack('<256H',*[((r>>3)<<10)|((g>>3)<<5)|(b>>3) for r,g,b in pal])
    lib+=bytes(idx.astype('uint8').flatten())
    # floor picture, about the size of the original small items
    if name=='Dryada':   # a thin string lying diagonally: flat and bolder on the floor
        fidx,fpal=floor_picture(source(path,False).rotate(-22,expand=True,resample=Image.BICUBIC),W=100,H=70,bold=2)
    else:
        fidx,fpal=floor_picture(src)
    fl=Image.fromarray(fidx.astype('uint8'),'P'); fl.putpalette([c for p in fpal for c in p])
    write_pcx(os.path.join(OUT,'MAT%02d.PCX'%k), fl, fpal)
    floors.append((fidx,fpal))
    # preview
    ic=Image.new('RGB',(45,55)); ic.putdata([pal[i] for i in idx.flatten()])
    x=(k%9)*110+10; y=(k//9)*140+5
    sheet.paste(ic.resize((90,110),Image.NEAREST),(x,y)); d.text((x,y+114),name,fill=(230,200,120))
# pad library to 18 icons (it has exactly 18)
assert len(ITEMS)==18
open(os.path.join(OUT,'MATERIAL.LIB'),'wb').write(lib)
sheet.save(os.path.join(OUT,'_nahled.png'))
print(len(lib))
# the floor pictures on a forest floor and on rock (to see how they stand out)
fp=Image.new('RGB',(18*106+10,2*80),(0,0,0)); fp.paste((70,82,48),(0,0,fp.width,80)); fp.paste((58,54,50),(0,80,fp.width,160))
for k,(fidx,fpal) in enumerate(floors):
    im=Image.new('RGB',(fidx.shape[1],fidx.shape[0])); im.putdata([fpal[i] for i in fidx.flatten()])
    m=Image.fromarray(((fidx>0)*255).astype('uint8'))
    for row in (0,1): fp.paste(im,(10+k*106,row*80+6),m)
fp.save(os.path.join(OUT,'_zem.png'))
