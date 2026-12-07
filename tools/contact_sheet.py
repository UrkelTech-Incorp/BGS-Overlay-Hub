"""Contact sheet of the 13 Depth-pack styles from previews/1080p -> previews/new-styles-contact-sheet.png"""
from PIL import Image, ImageDraw, ImageFont
ROOT='/workspace/BGS-Overlay-Hub'
N=[('fiber','Fiber Vortex',560,640),('ember','Ember Smoke',1100,320),('cube','Holo Cube',780,300),('cloud','Pixel Cloud',960,420),('hologram','Hologram Dancer',620,560),('shadow','Shadow Dance',1280,340),('city','Bass City',1100,420),
   ('orbit','Planet Orbit',640,640),('led','LED Marquee',1280,250),('metal','Liquid Metal',880,340),('aurora','Aurora Veil',1600,260),('shards','Prism Shards',900,420),('flow','Cover Flow 3D',1100,380)]
TW,TH,PAD,LBL=720,420,24,40; cols=4; rows=4
W=cols*TW+(cols+1)*PAD; H=110+rows*(TH+LBL+PAD)+PAD
g=Image.new('RGB',(W,H),(6,7,12)); d=ImageDraw.Draw(g)
F='/usr/share/fonts/truetype/sand-box/google/'
big=ImageFont.truetype(F+'Orbitron/Orbitron-VariableFont_wght.ttf',38); f=ImageFont.truetype(F+'Inter/Inter-VariableFont_opsz,wght.ttf',22); sm=ImageFont.truetype(F+'Inter/Inter-VariableFont_opsz,wght.ttf',17)
d.text((PAD,26),'BGS OVERLAY HUB  |  DEPTH PACK  |  13 new 3D styles',font=big,fill=(229,228,226))
d.text((PAD,76),'Blu-BGS Studios Aurasonic  -  headless Chrome renders at 1920×1080 with SAMPLE song data, transparent background shown on a checkerboard',font=sm,fill=(140,150,170))
def checker(w,h):
    c=Image.new('RGB',(w,h),(34,37,46)); cd=ImageDraw.Draw(c)
    for y in range(0,h,24):
        for x in range(0,w,24):
            if (x//24+y//24)%2: cd.rectangle([x,y,x+23,y+23],fill=(24,26,33))
    return c
for i,(n,label,sw,sh) in enumerate(N):
    im=Image.open(f'{ROOT}/previews/1080p/{n}.png').convert('RGBA')
    k=min(1920/sw,1080/sh); w,h=sw*k,sh*k; x0,y0=(1920-w)/2,(1080-h)/2
    pad=0.04*max(w,h); box=(max(0,int(x0-pad)),max(0,int(y0-pad)),min(1920,int(x0+w+pad)),min(1080,int(y0+h+pad)))
    im=im.crop(box); im.thumbnail((TW,TH),Image.LANCZOS)
    c,r=i%cols,i//cols; ox=PAD+c*(TW+PAD); oy=110+PAD+r*(TH+LBL+PAD)
    if r==rows-1: ox+= (cols-1)*(TW+PAD)//2   # centre the 13th tile
    bg=checker(TW,TH).convert('RGBA'); bg.alpha_composite(im,((TW-im.width)//2,(TH-im.height)//2)); g.paste(bg.convert('RGB'),(ox,oy))
    d.text((ox+4,oy+TH+8),f'{i+1}. {label}',font=f,fill=(0,160,255)); d.text((ox+TW-4,oy+TH+11),f'/overlay/{n}',font=sm,fill=(150,160,180),anchor='ra')
g.save(f'{ROOT}/previews/new-styles-contact-sheet.png',optimize=True); print(g.size)
