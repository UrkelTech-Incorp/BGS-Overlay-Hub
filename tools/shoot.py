#!/usr/bin/env python3
"""Render screenshots of every overlay with SAMPLE data using headless Chrome.
usage: python3 tools/shoot.py [overlay ...]"""
import json, subprocess, sys, time, os, urllib.request
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 7791
SIZES = {'card': (640, 240), 'chrome': (760, 220), 'vinyl': (820, 340), 'spectrum': (1180, 200),
         'glitch': (780, 240), 'minimal': (960, 160), 'pulse': (620, 620), 'ticker': (1920, 72), 'splash': (960, 340), 'waveform': (960, 340), 'drip': (900, 260), 'hex': (800, 300), 'warp': (860, 300), 'suit': (1020, 400), 'duo': (1140, 400),
         # Depth pack
         'fiber': (560, 640), 'ember': (1100, 320), 'cube': (780, 300), 'cloud': (960, 420), 'hologram': (620, 560), 'shadow': (1280, 340), 'city': (1100, 420),
         'orbit': (640, 640), 'led': (1280, 250), 'metal': (880, 340), 'aurora': (1600, 260), 'shards': (900, 420), 'flow': (1100, 380),
         # Time Echo pack
         'echocard': (960, 340), 'echowave': (1280, 420), 'echoburst': (1000, 720), 'echovinyl': (1560, 560),
         # Time Echo II
         'echostage': (1280, 720), 'echocity': (1600, 900), 'echosunset': (1600, 900), 'echoholo': (1200, 760), 'echoline': (1280, 760), 'echolight': (1400, 760), 'divinocat': (1400, 760)}
DEPTH_GL = {'fiber', 'ember', 'cloud', 'hologram', 'shadow', 'city', 'orbit', 'metal', 'aurora', 'shards'}
THEMES = {'pulse': 'aurasonic'}
def post(path, body):
    r = urllib.request.Request(f'http://127.0.0.1:{PORT}{path}', json.dumps(body).encode(), {'Content-Type': 'application/json'})
    return urllib.request.urlopen(r).read()
def main(names):
    srv = subprocess.Popen(['node', 'src/index.js', '--port', str(PORT), '--no-config'], cwd=ROOT, stdout=subprocess.DEVNULL)
    time.sleep(1.2)
    os.makedirs(f'{ROOT}/screenshots', exist_ok=True)
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
            for name in names or SIZES:
                w, h = SIZES[name]
                pad = 40
                ctx = b.new_context(viewport={'width': w + (0 if name == 'ticker' else pad * 2), 'height': h + pad * 2}, device_scale_factor=2)
                pg = ctx.new_page()
                pg.on('console', lambda m: print('console', m.text) if m.type == 'error' else None)
                post('/api/test', {'on': True, 'index': 0, 'positionMs': 82000, 'stay': True})
                th = THEMES.get(name, 'bgs')
                pg.goto(f'http://127.0.0.1:{PORT}/overlay/{name}?bg=checker&fit=none&pos=center&theme={th}')
                pg.wait_for_timeout(2600)
                if name == 'flow':   # cover flow shows song history: play a few samples first
                    for k in (1, 2, 3, 0): post('/api/test', {'on': True, 'index': k, 'positionMs': 82000, 'stay': True}); pg.wait_for_timeout(900)
                    pg.wait_for_timeout(1200)
                if name in DEPTH_GL:   # Depth pack WebGL styles (hologram/shadow load the dancer model first)
                    pg.wait_for_function('window.__fxReady === true', timeout=30000); pg.wait_for_timeout(2500)
                if name in ('suit', 'duo'):   # WebGL dancers: wait for the model + mocap, then the LED power-on sweep
                    pg.wait_for_function('window.__danceReady', timeout=30000); pg.wait_for_timeout(2600)
                pg.screenshot(path=f'{ROOT}/screenshots/{name}.png')
                print('shot', name)
                ctx.close()
            b.close()
    finally:
        srv.terminate()
if __name__ == '__main__': main(sys.argv[1:])
