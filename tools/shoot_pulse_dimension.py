#!/usr/bin/env python3
"""Pulse x Dimension Engine previews: real hub + synthetic phone FFT feed (tools/feed-audio.js),
headless Chrome screenshots (transparent PNG) of /overlay/pulse in idle / groove / build / drop and
with each tier switched off, a labelled contact sheet, and frame-time numbers from ?perf."""
import json, subprocess, time, os, urllib.request, statistics
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont
ROOT='/workspace/BGS-Overlay-Hub'; PORT=7796; OUT=f'{ROOT}/previews/pulse-dimension'; os.makedirs(OUT,exist_ok=True)
def post(body):
    r=urllib.request.Request(f'http://127.0.0.1:{PORT}/api/test',json.dumps(body).encode(),{'Content-Type':'application/json'}); urllib.request.urlopen(r).read()
# name, query, feed plan (None = no audio), playing, seconds before the shot  (intro uses an early song position)
SHOTS=[
 ('idle','',None,False,4),
 ('intro','','intro:60',True,7),
 ('groove','','groove:60',True,10),
 ('build','','groove:8,build:9,drop:30',True,15.5),
 ('drop','','groove:8,build:8,drop:30',True,17.6),
 ('drop-4d-off','&d4=0','groove:8,build:8,drop:30',True,17.6),
 ('drop-5d-off','&d5=0','groove:8,build:8,drop:30',True,17.6),
 ('drop-6d-off','&d6=0','groove:8,build:8,drop:30',True,17.6),
 ('drop-all-off','&d4=0&d5=0&d6=0','groove:8,build:8,drop:30',True,17.6),
 ('debug-label','&debug','groove:8,build:8,drop:30',True,18.5),
]
srv=subprocess.Popen(['node','src/index.js','--port',str(PORT),'--no-config'],cwd=ROOT,stdout=subprocess.DEVNULL); time.sleep(1.2)
results=[]
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for name,q,plan,playing,wait in SHOTS:
      post({'on':True,'index':1,'positionMs':2000 if name=='intro' else 62000,'stay':True,'playing':playing})
      ctx=b.new_context(viewport={'width':620,'height':680},device_scale_factor=2); pg=ctx.new_page()
      errs=[]; pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror',lambda e: errs.append(str(e)))
      pg.goto(f'http://127.0.0.1:{PORT}/overlay/pulse?always=1&pause=0&perf=1&quality=full{q}'); pg.wait_for_timeout(600)
      feeder=subprocess.Popen(['node','tools/feed-audio.js',str(PORT),plan],cwd=ROOT,stdout=subprocess.DEVNULL) if plan else None
      states=[]; t0=time.time()
      while time.time()-t0<wait:
        pg.wait_for_timeout(250); s=pg.evaluate('BGSDimension.getState().state')
        if not states or states[-1][1]!=s: states.append((round(time.time()-t0,1),s))
      pg.screenshot(path=f'{OUT}/{name}.png',omit_background=True)
      info=pg.evaluate('''()=>{const p=window.__dimPerf, s=p.samples.slice(-240).sort((a,b)=>a-b), iv=p.intervals.slice(-240).sort((a,b)=>a-b); const st=BGSDimension.getStats();
        return {state:BGSDimension.getState(), src:BGSDimension.getSource(), flags:BGSDimension.getFlags(), motion:BGSDimension.getMotion(),
          frames:s.length, raf:iv.reduce((a,b)=>a+b,0)/Math.max(1,iv.length), rafP95:iv[Math.floor(iv.length*.95)]||0, avg:s.reduce((a,b)=>a+b,0)/Math.max(1,s.length), p95:s[Math.floor(s.length*.95)]||0, max:s[s.length-1]||0, engUpd:st.updateMs, engCommit:st.commitMs, quality:st.quality}}''')
      if feeder: feeder.terminate()
      results.append({'name':name,'timeline':states,**info,'errors':errs[:3]})
      print(name, states, info['src'], 'motion %.2f'%info['motion'], 'js avg %.2fms p95 %.2fms max %.2fms | rAF interval avg %.2fms p95 %.2fms (n=%d) q%d'%(info['avg'],info['p95'],info['max'],info['raf'],info['rafP95'],info['frames'],info['quality']), 'ERR' if errs else '', errs[:2], flush=True)
      ctx.close()
    b.close()
finally: srv.terminate()
json.dump(results,open(f'{OUT}/results.json','w'),indent=1)
# contact sheet
LAB={'idle':'IDLE (paused) - still, dimmed','intro':'INTRO - sparse slow spokes','groove':'GROOVE - normal','build':'BUILD - pre-extend + pre-brighten','drop':'DROP - all tiers on','drop-4d-off':'DROP - 4D off','drop-5d-off':'DROP - 5D off','drop-6d-off':'DROP - 6D off','drop-all-off':'DROP - all tiers off','debug-label':'?debug state label'}
ims=[(n,Image.open(f'{OUT}/{n}.png').convert('RGBA')) for n,*_ in SHOTS]
W,Hh=620,680; cols=5; rows=(len(ims)+cols-1)//cols; pad=16; lab=34
sheet=Image.new('RGB',(cols*(W+pad)+pad,rows*(Hh+lab+pad)+pad+60),(16,25,35)); d=ImageDraw.Draw(sheet)
try: f=ImageFont.truetype(f'{ROOT}/public/fonts/Rajdhani-Bold.ttf',26); ft=ImageFont.truetype(f'{ROOT}/public/fonts/orbitron-var.ttf',30)
except Exception: f=ft=ImageFont.load_default()
d.text((pad,14),'7. AURASONIC PULSE  x  BGS DIMENSION ENGINE (4D TIME ECHO / 5D AWARENESS / 6D PHASE LIGHT)',fill=(53,200,255),font=ft)
for k,(n,im) in enumerate(ims):
    x=pad+(k%cols)*(W+pad); y=60+pad+(k//cols)*(Hh+lab+pad)
    tile=Image.new('RGBA',(W,Hh),(10,14,22,255)); im=im.resize((W,Hh)); tile.alpha_composite(im); sheet.paste(tile.convert('RGB'),(x,y+lab))
    r=next(r for r in results if r['name']==n); d.text((x,y+2),f"{LAB[n]}   [engine: {r['state']['state']}]",fill=(229,228,226),font=f)
sheet.save(f'{OUT}/contact-sheet.png'); print('sheet',sheet.size)
