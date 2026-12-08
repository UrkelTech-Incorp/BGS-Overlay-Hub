#!/usr/bin/env python3
"""Time Echo pack previews (overlays 29-32): real hub + synthetic FFT feed (tools/feed-audio.js), headless Chrome
screenshots (transparent PNG) of each style in groove / drop / paused at 16:9 and groove at 9:16, frame-time numbers
from ?perf (window.__dimPerf), and a labelled contact sheet in previews/time-echo/.
usage: python3 tools/shoot_time_echo.py [style ...]"""
import json, subprocess, sys, time, os, urllib.request
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 7797; OUT = f'{ROOT}/previews/time-echo'; os.makedirs(OUT, exist_ok=True)
STYLES = [('echocard', 'Time Echo Card', 29, (960, 340), (600, 880), 0), ('echowave', 'Echo Waveform Ticker', 30, (1280, 420), (720, 960), 1),
          ('echoburst', 'Echo Radial Burst', 31, (1000, 720), (720, 1000), 2), ('echovinyl', 'Echo Vinyl', 32, (1340, 560), (720, 1100), 3)]
# shot, query, feed plan (None = no audio), playing, seconds before the shot, portrait?
SHOTS = [('groove', '', 'groove:60', True, 7, False), ('drop', '', 'groove:8,build:8,drop:30', True, 17.6, False),
         ('paused', '', None, False, 4, False), ('portrait', '&layout=portrait', 'groove:60', True, 7, True)]
def post(body):
    r = urllib.request.Request(f'http://127.0.0.1:{PORT}/api/test', json.dumps(body).encode(), {'Content-Type': 'application/json'}); urllib.request.urlopen(r).read()
PERF_JS = '''()=>{const p=window.__dimPerf, s=p.samples.slice(-300).sort((a,b)=>a-b), iv=p.intervals.slice(-300).sort((a,b)=>a-b), st=BGSDimension.getStats();
 const art=[...document.querySelectorAll('.bgs-art')].map(e=>({on:!!e.querySelector('img.on'),ph:e.classList.contains('no-art')}));
 return {state:BGSDimension.getState().state, src:BGSDimension.getSource(), motion:BGSDimension.getMotion(), frames:s.length,
  avg:s.reduce((a,b)=>a+b,0)/Math.max(1,s.length), p95:s[Math.floor(s.length*.95)]||0, max:s[s.length-1]||0,
  raf:iv.reduce((a,b)=>a+b,0)/Math.max(1,iv.length), rafP95:iv[Math.floor(iv.length*.95)]||0, quality:st.quality, elements:st.elements, art,
  portrait:document.body.classList.contains('te-portrait'), stage:[+document.getElementById('stage').dataset.w,+document.getElementById('stage').dataset.h]}}'''
def main(only):
    srv = subprocess.Popen(['node', 'src/index.js', '--port', str(PORT), '--no-config', '--no-pc-audio'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1.2)
    results = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
            for name, label, num, land, port, cover in STYLES:
                if only and name not in only: continue
                for shot, q, plan, playing, wait, portrait in SHOTS:
                    post({'on': True, 'index': cover, 'positionMs': 82000, 'stay': True, 'playing': playing})
                    w, h = port if portrait else land
                    ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1 if portrait else 2); pg = ctx.new_page()
                    errs = []; pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
                    pg.goto(f'http://127.0.0.1:{PORT}/overlay/{name}?always=1&pause=0&perf=1&quality=full{q}'); pg.wait_for_timeout(600)
                    feeder = subprocess.Popen(['node', 'tools/feed-audio.js', str(PORT), plan], cwd=ROOT, stdout=subprocess.DEVNULL) if plan else None
                    pg.wait_for_timeout(int(wait * 1000))
                    pg.screenshot(path=f'{OUT}/{name}-{shot}.png', omit_background=True)
                    info = pg.evaluate(PERF_JS)
                    if feeder: feeder.terminate()
                    results.append({'style': name, 'number': num, 'shot': shot, **info, 'errors': errs[:3]})
                    print(f"{num}. {name:9s} {shot:8s} state={info['state']:9s} src={info['src']:10s} js avg {info['avg']:.2f} ms p95 {info['p95']:.2f} max {info['max']:.2f} | rAF {info['raf']:.2f} ms p95 {info['rafP95']:.2f} (n={info['frames']}) q{info['quality']} art={info['art']} stage={info['stage']}", 'ERR ' + str(errs[:2]) if errs else '', flush=True)
                    ctx.close()
            b.close()
    finally: srv.terminate()
    prev = {}
    try: prev = {(r['style'], r['shot']): r for r in json.load(open(f'{OUT}/frame-times.json'))}
    except Exception: pass
    for r in results: prev[(r['style'], r['shot'])] = r
    allr = list(prev.values()); json.dump(allr, open(f'{OUT}/frame-times.json', 'w'), indent=1)
    sheet(allr)
def sheet(results):
    TW, TH, PAD, LAB = 560, 330, 18, 30; PW = 230
    W = PAD + 3 * (TW + PAD) + PW + PAD; H = 96 + len(STYLES) * (max(TH, 1) + LAB + PAD) + PAD
    g = Image.new('RGB', (W, H), (16, 25, 35)); d = ImageDraw.Draw(g)
    F = f'{ROOT}/public/fonts/'; big = ImageFont.truetype(F + 'orbitron-var.ttf', 30); f = ImageFont.truetype(F + 'Rajdhani-Bold.ttf', 22); sm = ImageFont.truetype(F + 'Rajdhani-SemiBold.ttf', 18)
    d.text((PAD, 20), 'BGS OVERLAY HUB  |  TIME ECHO PACK  |  29-32', font=big, fill=(53, 200, 255))
    d.text((PAD, 62), 'headless Chrome, synthetic FFT feed (tools/feed-audio.js), sample covers; transparent PNGs shown on a checkerboard; js = per-frame script time', font=sm, fill=(150, 165, 185))
    def checker(w, h):
        c = Image.new('RGB', (w, h), (34, 37, 46)); cd = ImageDraw.Draw(c)
        for y in range(0, h, 20):
            for x in range(0, w, 20):
                if (x // 20 + y // 20) % 2: cd.rectangle([x, y, x + 19, y + 19], fill=(24, 26, 33))
        return c
    by = {(r['style'], r['shot']): r for r in results}
    for row, (name, label, num, *_ ) in enumerate(STYLES):
        y = 96 + row * (TH + LAB + PAD)
        for col, (shot, tw, th) in enumerate([('groove', TW, TH), ('drop', TW, TH), ('paused', TW, TH), ('portrait', PW, TH)]):
            x = PAD + col * (TW + PAD)
            path = f'{OUT}/{name}-{shot}.png'
            if not os.path.exists(path): continue
            im = Image.open(path).convert('RGBA'); im.thumbnail((tw, th), Image.LANCZOS)
            bg = checker(tw, th).convert('RGBA'); bg.alpha_composite(im, ((tw - im.width) // 2, (th - im.height) // 2)); g.paste(bg.convert('RGB'), (x, y + LAB))
            r = by.get((name, shot), {}); t = f"{shot.upper()}  [{r.get('state', '?')}]  js {r.get('avg', 0):.2f}/{r.get('p95', 0):.2f} ms" if shot != 'portrait' else f"9:16  js {r.get('avg', 0):.2f} ms"
            d.text((x + 2, y + 4), (f'{num}. {label}   ' if col == 0 else '') + t, font=f if col == 0 else sm, fill=(229, 228, 226) if col == 0 else (53, 200, 255))
    g.save(f'{OUT}/contact-sheet.png', optimize=True); print('sheet', g.size)
if __name__ == '__main__':
    if sys.argv[1:2] == ['--sheet']: sheet(json.load(open(f'{OUT}/frame-times.json')))
    else: main(sys.argv[1:])
