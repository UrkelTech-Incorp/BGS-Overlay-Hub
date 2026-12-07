#!/usr/bin/env python3
"""Shoot the Depth-pack overlays (and any overlay named on the command line) at 1920x1080 (or 3840x2160 with --4k) with SAMPLE data, transparent PNGs."""
import json, subprocess, sys, time, os, urllib.request
from playwright.sync_api import sync_playwright
ROOT='/workspace/BGS-Overlay-Hub'; PORT=7794
ALL=['fiber','ember','cube','cloud','hologram','shadow','city','orbit','led','metal','aurora','shards','flow']
args=[a for a in sys.argv[1:] if not a.startswith('--')]
K4='--4k' in sys.argv; VW,VH=(3840,2160) if K4 else (1920,1080)
OUT=f'{ROOT}/previews/{"4k" if K4 else "1080p"}'; os.makedirs(OUT,exist_ok=True)
extra=next((a[3:] for a in sys.argv if a.startswith('--q')),'')
def post(body):
    r=urllib.request.Request(f'http://127.0.0.1:{PORT}/api/test',json.dumps(body).encode(),{'Content-Type':'application/json'}); urllib.request.urlopen(r).read()
srv=subprocess.Popen(['node','src/index.js','--port',str(PORT),'--no-config'],cwd=ROOT,stdout=subprocess.DEVNULL); time.sleep(1.2)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    for i,name in enumerate(args or ALL):
      ctx=b.new_context(viewport={'width':VW,'height':VH},device_scale_factor=1); pg=ctx.new_page()
      errs=[]; pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror',lambda e: errs.append(str(e)))
      post({'on':True,'index':0,'positionMs':82000,'stay':True})
      pg.goto(f'http://127.0.0.1:{PORT}/overlay/{name}?theme=bgs{extra}')
      pg.wait_for_timeout(1500)
      if name=='flow':  # build up a little song history for the carousel
        for k in (1,2,3,0): post({'on':True,'index':k,'positionMs':82000,'stay':True}); pg.wait_for_timeout(900)
      try: pg.wait_for_function('window.__fxReady!==false',timeout=40000)
      except Exception as e: errs.append('ready timeout')
      pg.wait_for_timeout(3500)
      info=pg.evaluate('''()=>[...document.querySelectorAll('canvas')].map(c=>c.id+':'+c.width+'x'+c.height)''')
      pg.screenshot(path=f'{OUT}/{name}.png',omit_background=True)
      print('shot',name,info,'ERR' if errs else '',errs[:3],flush=True)
      ctx.close()
    b.close()
finally: srv.terminate()

if '--no-contact' not in sys.argv:
    import subprocess as sp
    sp.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'contact_sheet.py')])
