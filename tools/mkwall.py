# side texture (150x750) from a front texture (500x750), like the walls of the game:
# trapezoid, column 0 = near edge (full height), the wall ends at x=W
import numpy as np
from PIL import Image
W=77
VP_X, VP_Y = 256.0, 215.0     # vanishing point (rows: 0 = floor)
H=746.0
def side_from_front(front_rgb):
    a=np.asarray(front_rgb).astype(np.float32)          # 750x500x3
    out=np.zeros((750,150,3),np.float32); mask=np.zeros((750,150),bool)
    ratio=(VP_X-W)/VP_X                                  # height at far edge / near edge
    zr=1/ratio                                           # z1/z0
    for x in range(W):
        s=x/W*(1-1/zr)                                   # 1 - z0/z
        z=1/(1-s)                                        # z/z0
        t=(z-1)/(zr-1)                                   # 0..1 along the wall
        u=min(499,int(t*500))
        k=(VP_X-x)/VP_X                                  # vertical scale at x
        top=VP_Y-VP_Y*k; bot=VP_Y+(H-VP_Y)*k
        for y in range(int(np.ceil(top)), int(bot)+1):
            v=(y-top)/(bot-top)*749
            out[y,x]=a[int(v),u]; mask[y,x]=True
    return out.astype(np.uint8), mask
