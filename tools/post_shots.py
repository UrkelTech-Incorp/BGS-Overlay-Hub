#!/usr/bin/env python3
"""After tools/shoot.py: make settings-page thumbnails (public/previews/*.jpg), gallery.png and settings.png."""
import os, subprocess, time, json, urllib.request
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SH = f'{ROOT}/screenshots'; PV = f'{ROOT}/public/previews'
NAMES = [('card','Neon Card'),('chrome','Chrome Glass'),('vinyl','Vinyl Spin'),('spectrum','Spectrum Bar'),('glitch','Cyber Glitch'),('minimal','Minimal Lower-Third'),('pulse','Aurasonic Pulse'),('ticker','Ticker'),
         ('splash','Paint Splash'),('waveform','Neon Waveform'),('drip','Liquid Drip'),('hex','Hex Tunnel'),('warp','Warp Burst'),('suit','Neon Suit'),('duo','Electric Duo'),
         ('fiber','Fiber Vortex'),('ember','Ember Smoke'),('cube','Holo Cube'),('cloud','Pixel Cloud'),('hologram','Hologram Dancer'),('shadow','Shadow Dance'),('city','Bass City'),
         ('orbit','Planet Orbit'),('led','LED Marquee'),('metal','Liquid Metal'),('aurora','Aurora Veil'),('shards','Prism Shards'),('flow','Cover Flow 3D'),
         ('echocard','Time Echo Card'),('echowave','Echo Waveform Ticker'),('echoburst','Echo Radial Burst'),('echovinyl','Echo Vinyl'),
         ('echostage','Echo Stage'),('echocity','Echo City'),('echosunset','Echo Sunset'),('echoholo','Echo Hologram'),('echoline','Echo Line Dancer'),('echolight','Echo Lightning'),('divinocat','Divino Cat')]
os.makedirs(PV, exist_ok=True)
# thumbnails: composite on the checker the settings page already shows -> keep alpha-free dark bg
for n,_ in NAMES:
    im = Image.open(f'{SH}/{n}.png').convert('RGB'); im.thumbnail((760, 300))
    im.save(f'{PV}/{n}.jpg', quality=82)
# gallery
CW, CH, PADD = 620, 330, 22
cols = 3; rows = (len(NAMES)+cols-1)//cols
W = cols*CW + (cols+1)*PADD; H = rows*(CH+34) + (rows+1)*PADD + 90
g = Image.new('RGB', (W, H), (5,6,10)); d = ImageDraw.Draw(g)
font = ImageFont.truetype('/usr/share/fonts/truetype/sand-box/google/Inter/Inter-VariableFont_opsz,wght.ttf', 20)
big = ImageFont.truetype('/usr/share/fonts/truetype/sand-box/google/Orbitron/Orbitron-VariableFont_wght.ttf', 30)
d.text((PADD, 24), f'BGS OVERLAY HUB  -  {len(NAMES)} overlay styles (sample data)', font=big, fill=(229,228,226))
for i,(n,label) in enumerate(NAMES):
    c, r = i % cols, i // cols
    x = PADD + c*(CW+PADD); y = 90 + PADD + r*(CH+34+PADD)
    im = Image.open(f'{SH}/{n}.png').convert('RGB'); im.thumbnail((CW, CH), Image.LANCZOS)
    g.paste(im, (x + (CW-im.width)//2, y + (CH-im.height)//2))
    d.text((x+4, y+CH+4), f'{i+1}. {label}  —  /overlay/{n}', font=font, fill=(0,127,255))
g.save(f'{SH}/gallery.png'); print('gallery', g.size)
# settings page screenshot
srv = subprocess.Popen(['node','src/index.js','--port','7792','--no-config'], cwd=ROOT, stdout=subprocess.DEVNULL); time.sleep(1.2)
try:
    r = urllib.request.Request('http://127.0.0.1:7792/api/test', json.dumps({'on':True,'index':0,'positionMs':82000,'stay':True}).encode(), {'Content-Type':'application/json'}); urllib.request.urlopen(r).read()
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = b.new_page(viewport={'width':1280,'height':900}); pg.goto('http://127.0.0.1:7792/'); pg.wait_for_timeout(1500)
        pg.screenshot(path=f'{SH}/settings.png', full_page=True); b.close()
finally: srv.terminate()
