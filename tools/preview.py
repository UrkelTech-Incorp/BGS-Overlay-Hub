#!/usr/bin/env python3
"""Record short track-change previews (SAMPLE data) -> screenshots/preview-*.gif and preview-track-change.mp4"""
import json, os, subprocess, time, urllib.request, glob, shutil
from playwright.sync_api import sync_playwright
import sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 7793
SH = f'{ROOT}/screenshots'; TMP = '/tmp/bgs-rec'
ALL = {'splash':(960,340), 'waveform':(960,340), 'card':(640,240), 'suit':(1020,400), 'duo':(1140,400)}
args=[a for a in sys.argv[1:] if a!='--no-mp4']
NO_MP4='--no-mp4' in sys.argv[1:]
if args:
    CLIPS=[(n, ALL[n][0], ALL[n][1], 'bg=stream') for n in args]
else:
    CLIPS = [('splash', 960, 340, 'bg=stream'), ('waveform', 960, 340, 'bg=stream'), ('card', 640, 240, 'bg=stream')]
def post(body):
    r = urllib.request.Request(f'http://127.0.0.1:{PORT}/api/test', json.dumps(body).encode(), {'Content-Type': 'application/json'}); urllib.request.urlopen(r).read()
shutil.rmtree(TMP, ignore_errors=True); os.makedirs(TMP)
srv = subprocess.Popen(['node', 'src/index.js', '--port', str(PORT), '--no-config'], cwd=ROOT, stdout=subprocess.DEVNULL); time.sleep(1.2)
meta = {}
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for name, w, h, q in CLIPS:
            post({'on': False}); time.sleep(.3)
            ctx = b.new_context(viewport={'width': w, 'height': h})
            pg = ctx.new_page(); os.makedirs(f'{TMP}/{name}')
            pg.goto(f'http://127.0.0.1:{PORT}/overlay/{name}?{q}&fit=none&pos=center&theme=bgs'); pg.wait_for_timeout(500)
            t0 = time.time(); n = 0; events = [(0.2, 0), (3.6, 1), (7.0, 3)]; ev = 0
            while time.time() - t0 < 10:
                el = time.time() - t0
                if ev < len(events) and el >= events[ev][0]:
                    post({'on': True, 'index': events[ev][1], 'positionMs': 40000 if ev == 0 else 12000, 'stay': True}); ev += 1
                pg.screenshot(path=f'{TMP}/{name}/f{n:04d}.jpg', type='jpeg', quality=92); n += 1
            meta[name] = n / (time.time() - t0)
            print(name, n, 'frames', round(meta[name], 1), 'fps')
            ctx.close()
        b.close()
finally: srv.terminate()
vids = {}
for name, w, h, q in CLIPS:
    fps = round(meta[name], 2)
    gif = f'{SH}/preview-{name}.gif'
    vf = 'scale=%d:-1:flags=lanczos' % min(w, 560)
    subprocess.run(['ffmpeg','-y','-loglevel','error','-framerate',str(fps),'-start_number','4','-i',f'{TMP}/{name}/f%04d.jpg','-vf',vf+',fps=12,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none',gif],check=True)
    print(gif, os.path.getsize(gif)//1024, 'KB')
if not NO_MP4:
    inputs=[]; fc=''
    for i,(name,w,h,q) in enumerate(CLIPS):
        inputs += ['-framerate',str(round(meta[name],2)),'-start_number','4','-i',f'{TMP}/{name}/f%04d.jpg']
        fc += f'[{i}:v]scale=-2:340,pad=960:340:(ow-iw)/2:0:color=0x05060A,fps=30,setsar=1[v{i}];'
    fc += ''.join(f'[v{i}]' for i in range(len(CLIPS))) + f'concat=n={len(CLIPS)}:v=1:a=0[out]'
    subprocess.run(['ffmpeg','-y','-loglevel','error',*inputs,'-filter_complex',fc,'-map','[out]','-c:v','libx264','-pix_fmt','yuv420p','-crf','20',f'{SH}/preview-track-change.mp4'],check=True)
    print('mp4', os.path.getsize(f'{SH}/preview-track-change.mp4')//1024,'KB')

