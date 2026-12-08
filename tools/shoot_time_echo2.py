#!/usr/bin/env python3
"""Time Echo II previews (overlays 33-38): real hub + synthetic FFT feed (tools/feed-audio.js), headless Chrome.
Per style: groove / drop / paused at 16:9 and groove / drop at 9:16 (transparent PNGs in previews/time-echo-2/), the same
frames composited on black (previews/time-echo-2/black/), a 4-frame pose strip for the dancer styles (proof that the
figures change pose with the music), frame times (?perf) and a labelled contact sheet.
usage: python3 tools/shoot_time_echo2.py [style ...]   (--sheet rebuilds the sheet only)"""
import json, subprocess, sys, time, os, urllib.request
from PIL import Image, ImageDraw, ImageFont
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 7798
OUT = os.environ.get('TE2_OUT', f'{ROOT}/previews/time-echo-2'); BLK = f'{OUT}/black'; os.makedirs(BLK, exist_ok=True)
# name, label, gallery #, 16:9 size, 9:16 size, sample cover index, dancer?
STYLES = [('echostage', 'Echo Stage', 33, (1280, 720), (720, 1280), 0, False), ('echocity', 'Echo City', 34, (1600, 900), (900, 1600), 1, False),
          ('echosunset', 'Echo Sunset', 35, (1600, 900), (900, 1600), 2, True), ('echoholo', 'Echo Hologram', 36, (1200, 760), (760, 1240), 3, True),
          ('echoline', 'Echo Line Dancer', 37, (1280, 760), (760, 1280), 0, True), ('echolight', 'Echo Lightning', 38, (1400, 760), (760, 1280), 1, True),
          ('divinocat', 'Divino Cat', 39, (1400, 760), (760, 1280), 2, True)]
# shot, query, feed plan (None = no audio), playing, seconds before the shot, portrait?
SHOTS = [('groove', '', 'groove:60', True, 7, False), ('drop', '', 'groove:8,build:8,drop:30', True, 17.6, False),
         ('paused', '', None, False, 4, False), ('portrait', '&layout=portrait', 'groove:60', True, 8.3, True),
         ('portrait-drop', '&layout=portrait', 'groove:8,build:8,drop:30', True, 18.4, True)]
def post(body):
    r = urllib.request.Request(f'http://127.0.0.1:{PORT}/api/test', json.dumps(body).encode(), {'Content-Type': 'application/json'}); urllib.request.urlopen(r).read()
INFO_JS = '''()=>{const p=window.__dimPerf, s=p.samples.slice(-300).sort((a,b)=>a-b);
 const art=[...document.querySelectorAll('.bgs-art')].map(e=>({on:!!e.querySelector('img.on'),ph:e.classList.contains('no-art')}));
 const fit=TimeEcho.fitInfo().map(f=>({id:f.id,mode:f.mode,lines:f.lines,text:f.text}));
 const clip=[...document.querySelectorAll('.np .title,.np .artist')].map(e=>{const r=e.getBoundingClientRect(),st=document.getElementById('stage').getBoundingClientRect();return {id:e.id,inside:r.left>=st.left-1&&r.right<=st.right+1&&r.top>=st.top-1&&r.bottom<=st.bottom+1, over:e.scrollWidth>e.clientWidth+1&&!e.classList.contains('ft-mq')}});
 const dz=(window.__dancers||[]).map(d=>({clip:d.clip,drive:+d.drive.toFixed(2),frame:+d.frame.toFixed(1)}));
 return {state:BGSDimension.getState().state, src:BGSDimension.getSource(), frames:s.length, avg:s.reduce((a,b)=>a+b,0)/Math.max(1,s.length), p95:s[Math.floor(s.length*.95)]||0, art, fit, clip, dancers:dz}}'''
def black(src, dst):
    im = Image.open(src).convert('RGBA'); bg = Image.new('RGBA', im.size, (0, 0, 0, 255)); bg.alpha_composite(im); bg.convert('RGB').save(dst)
def main(only):
    from playwright.sync_api import sync_playwright
    srv = subprocess.Popen(['node', 'src/index.js', '--port', str(PORT), '--no-config', '--no-pc-audio'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1.2)
    results = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--enable-unsafe-swiftshader'])
            for name, label, num, land, port, cover, dancer in STYLES:
                if only and name not in only: continue
                for shot, q, plan, playing, wait, portrait in SHOTS:
                    post({'on': True, 'index': cover, 'positionMs': 82000, 'stay': True, 'playing': playing})
                    w, h = port if portrait else land
                    ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1); pg = ctx.new_page()
                    errs = []; pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
                    pg.goto(f'http://127.0.0.1:{PORT}/overlay/{name}?always=1&pause=0&perf=1&quality=full{q}'); pg.wait_for_timeout(600)
                    feeder = subprocess.Popen(['node', 'tools/feed-audio.js', str(PORT), plan], cwd=ROOT, stdout=subprocess.DEVNULL) if plan else None
                    pg.wait_for_timeout(int(wait * 1000))
                    pg.screenshot(path=f'{OUT}/{name}-{shot}.png', omit_background=True); black(f'{OUT}/{name}-{shot}.png', f'{BLK}/{name}-{shot}.png')
                    info = pg.evaluate(INFO_JS)
                    if dancer and shot == 'groove':   # pose strip: 4 frames 0.5 s apart while the groove plays
                        for k in range(4):
                            pg.wait_for_timeout(500); pg.screenshot(path=f'{OUT}/{name}-pose{k}.png', omit_background=True)
                        strip(name, w, h)
                    if feeder: feeder.terminate()
                    results.append({'style': name, 'number': num, 'shot': shot, **info, 'errors': errs[:3]})
                    print(f"{num}. {name:10s} {shot:13s} state={info['state']:9s} src={info['src']:10s} js {info['avg']:.2f}/{info['p95']:.2f} ms art={info['art']} fit={[(f['id'], f['mode'], f['lines']) for f in info['fit']]} clip={[c for c in info['clip'] if not c['inside'] or c['over']]} dancers={info['dancers']}", 'ERR ' + str(errs[:2]) if errs else '', flush=True)
                    ctx.close()
            b.close()
    finally: srv.terminate()
    prev = {}
    try: prev = {(r['style'], r['shot']): r for r in json.load(open(f'{OUT}/frame-times.json'))}
    except Exception: pass
    for r in results: prev[(r['style'], r['shot'])] = r
    allr = list(prev.values()); json.dump(allr, open(f'{OUT}/frame-times.json', 'w'), indent=1)
    sheet(allr)
def strip(name, w, h):
    tw = 420; th = int(h * tw / w); g = Image.new('RGB', (4 * tw + 5 * 8, th + 16), (0, 0, 0))
    for k in range(4):
        im = Image.open(f'{OUT}/{name}-pose{k}.png').convert('RGBA'); bg = Image.new('RGBA', im.size, (0, 0, 0, 255)); bg.alpha_composite(im)
        g.paste(bg.convert('RGB').resize((tw, th), Image.LANCZOS), (8 + k * (tw + 8), 8)); os.remove(f'{OUT}/{name}-pose{k}.png')
    g.save(f'{BLK}/{name}-poses.png')
def sheet(results):
    TW, TH, PAD, LAB = 480, 270, 16, 28; PW = 152
    cols = [('groove', TW), ('drop', TW), ('paused', TW), ('portrait', PW), ('portrait-drop', PW)]
    W = PAD + sum(c[1] + PAD for c in cols); H = 96 + len(STYLES) * (TH + LAB + PAD) + PAD
    g = Image.new('RGB', (W, H), (0, 0, 0)); d = ImageDraw.Draw(g)
    F = f'{ROOT}/public/fonts/'; big = ImageFont.truetype(F + 'orbitron-var.ttf', 28); f = ImageFont.truetype(F + 'Rajdhani-Bold.ttf', 21); sm = ImageFont.truetype(F + 'Rajdhani-SemiBold.ttf', 17)
    d.text((PAD, 20), 'BGS OVERLAY HUB  |  TIME ECHO II  |  33-38', font=big, fill=(53, 200, 255))
    d.text((PAD, 60), 'headless Chrome, synthetic FFT feed (tools/feed-audio.js), sample covers; transparent PNGs composited on black', font=sm, fill=(150, 165, 185))
    by = {(r['style'], r['shot']): r for r in results}
    for row, (name, label, num, *_) in enumerate(STYLES):
        y = 96 + row * (TH + LAB + PAD); x = PAD
        for col, (shot, tw) in enumerate(cols):
            path = f'{BLK}/{name}-{shot}.png'
            if os.path.exists(path):
                im = Image.open(path).convert('RGB'); im.thumbnail((tw, TH), Image.LANCZOS); g.paste(im, (x + (tw - im.width) // 2, y + LAB + (TH - im.height) // 2))
                d.rectangle([x, y + LAB, x + tw - 1, y + LAB + TH - 1], outline=(30, 40, 52))
            r = by.get((name, shot), {}); t = f"{shot.upper()} [{r.get('state', '?')}]" if 'portrait' not in shot else ('9:16' if shot == 'portrait' else '9:16 DROP')
            d.text((x + 2, y + 4), (f'{num}. {label}   ' if col == 0 else '') + t, font=f if col == 0 else sm, fill=(229, 228, 226) if col == 0 else (53, 200, 255))
            x += tw + PAD
    g.save(f'{OUT}/contact-sheet.png', optimize=True); print('sheet', g.size)
if __name__ == '__main__':
    if sys.argv[1:2] == ['--sheet']: sheet(json.load(open(f'{OUT}/frame-times.json')))
    else: main(sys.argv[1:])
