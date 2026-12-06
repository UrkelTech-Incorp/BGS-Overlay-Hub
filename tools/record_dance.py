#!/usr/bin/env python3
"""Render the 3D dance overlays to MP4 (headless Chrome, deterministic virtual clock).
usage: python3 tools/record_dance.py [suit|duo ...] [--secs 9] [--bg dark] [--dpr 1]
Writes screenshots/dance-<name>.mp4 at 30 fps (+ preview-<name>.gif). A track change fires at 1/2 the clip."""
import json, os, subprocess, sys, time, shutil, urllib.request
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 7794
SIZES = {'suit': (1020, 400), 'duo': (1140, 400)}
CLOCK = """(()=>{let vt=0;const q=[];const d0=Date.now();
performance.now=()=>vt;Date.now=()=>d0+vt;
window.requestAnimationFrame=(cb)=>{q.push(cb);return q.length};window.cancelAnimationFrame=()=>{};
window.__advance=(ms)=>{vt+=ms;const cbs=q.splice(0);for(const cb of cbs)cb(vt);};})();"""
def post(body):
    r = urllib.request.Request(f'http://127.0.0.1:{PORT}/api/test', json.dumps(body).encode(), {'Content-Type': 'application/json'}); urllib.request.urlopen(r).read()
def arg(name, default):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default
def main():
    names = [a for a in sys.argv[1:] if a in SIZES] or list(SIZES)
    secs = float(arg('--secs', 9)); bg = arg('--bg', 'dark'); dpr = float(arg('--dpr', 1)); fps = 30
    srv = subprocess.Popen(['node', 'src/index.js', '--port', str(PORT), '--no-config'], cwd=ROOT, stdout=subprocess.DEVNULL); time.sleep(1.2)
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
            for name in names:
                w, h = SIZES[name]; tmp = f'/tmp/bgs-dance/{name}'; shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
                post({'on': True, 'index': 0, 'positionMs': 61000, 'stay': True})
                ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=dpr)
                ctx.add_init_script(CLOCK)
                pg = ctx.new_page(); pg.on('pageerror', lambda e: print('pageerror', e)); pg.on('console', lambda m: m.type == 'error' and print('console', m.text))
                pg.goto(f'http://127.0.0.1:{PORT}/overlay/{name}?bg={bg}&fit=none&pos=center&theme=bgs')
                for _ in range(200):
                    if pg.evaluate('!!window.__danceReady'): break
                    pg.wait_for_timeout(100)
                for _ in range(45): pg.evaluate('__advance(33.3333)')   # settle (LED power-on sweep)
                n = int(secs * fps); change = n // 2
                for i in range(n):
                    if i == change:
                        post({'on': True, 'index': 1, 'positionMs': 30000, 'stay': True}); pg.wait_for_timeout(250)
                    pg.evaluate('__advance(33.3333)')
                    pg.screenshot(path=f'{tmp}/f{i:04d}.jpg', type='jpeg', quality=93)
                ctx.close()
                out = f'{ROOT}/screenshots/dance-{name}.mp4'
                subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(fps), '-i', f'{tmp}/f%04d.jpg', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', out], check=True)
                print(out, os.path.getsize(out) // 1024, 'KB', n, 'frames')
                gif = f'{ROOT}/screenshots/preview-{name}.gif'
                subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(fps), '-i', f'{tmp}/f%04d.jpg', '-vf', 'fps=12,scale=560:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none', gif], check=True)
                print(gif, os.path.getsize(gif) // 1024, 'KB')
            b.close()
    finally:
        srv.terminate()
if __name__ == '__main__': main()
