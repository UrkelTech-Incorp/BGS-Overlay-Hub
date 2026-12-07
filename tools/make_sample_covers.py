"""Locally generated SAMPLE album covers (no copyrighted art) for previews and sample songs.
Usage: python3 tools/make_sample_covers.py   (re-draws cover-0..3 and bgs-placeholder)
Drawn at 1200px and downscaled to 600px for crisp shapes. Output: public/samples/cover-N.png"""
import math, random, os
from PIL import Image, ImageDraw, ImageFilter, ImageFont
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = f'{ROOT}/public/samples'; os.makedirs(OUT, exist_ok=True)
F = ROOT + '/public/fonts/'
S = 1200
def font(name, size): return ImageFont.truetype(F + name, size)
def grad(c1, c2, angle=45):
    im = Image.new('RGB', (S, S)); px = im.load()
    a = math.radians(angle); dx, dy = math.cos(a), math.sin(a)
    for y in range(0, S, 2):
        for x in range(0, S, 2):
            t = ((x / S - .5) * dx + (y / S - .5) * dy) + .5; t = max(0, min(1, t))
            c = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))
            px[x, y] = c; 
    return im.resize((S, S)).filter(ImageFilter.GaussianBlur(1))
def lerp(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))
def vgrad(stops):
    im = Image.new('RGB', (1, S)); p = im.load()
    for y in range(S):
        t = y / (S - 1)
        for i in range(len(stops) - 1):
            t0, c0 = stops[i]; t1, c1 = stops[i + 1]
            if t0 <= t <= t1: p[0, y] = lerp(c0, c1, (t - t0) / max(1e-6, t1 - t0)); break
    return im.resize((S, S))
def glow(base, layer, radius, gain=1.0):
    g = layer.filter(ImageFilter.GaussianBlur(radius))
    return Image.blend(base, Image.composite(g, base, g.convert('L')), 0) if False else None

def cover_skyline():
    im = vgrad([(0, (8, 6, 40)), (.45, (60, 20, 120)), (.7, (230, 40, 140)), (.86, (255, 140, 60)), (1, (20, 8, 40))])
    d = ImageDraw.Draw(im)
    # sun with horizontal slices
    cx, cy, r = 600, 560, 250
    sun = Image.new('RGBA', (S, S)); sd = ImageDraw.Draw(sun)
    for y in range(cy - r, cy + r):
        t = (y - (cy - r)) / (2 * r)
        half = math.sqrt(max(0, r * r - (y - cy) ** 2))
        if y > cy - 40 and (y // 26) % 2 == 1 and y > cy: continue
        sd.line([(cx - half, y), (cx + half, y)], fill=lerp((255, 230, 90), (255, 60, 120), t), width=1)
    glowsun = sun.filter(ImageFilter.GaussianBlur(40))
    im = Image.alpha_composite(im.convert('RGBA'), glowsun); im = Image.alpha_composite(im, sun)
    d = ImageDraw.Draw(im)
    # perspective grid floor
    horizon = 800
    for i in range(1, 22):
        x = cx + (i - 11) * 140
        d.line([(cx + (i - 11) * 26, horizon), (x * 1.6 - cx * .6, S)], fill=(0, 230, 255, 200), width=3)
    yy = horizon; step = 8
    while yy < S:
        d.line([(0, yy), (S, yy)], fill=(255, 60, 200, 190), width=3); step *= 1.45; yy += step
    # skyline silhouettes
    rnd = random.Random(7); x = 0
    while x < S:
        w = rnd.randint(70, 150); h = rnd.randint(90, 330)
        d.rectangle([x, horizon - h, x + w, horizon + 6], fill=(10, 6, 30, 255))
        for wy in range(horizon - h + 18, horizon - 12, 30):
            for wx in range(x + 14, x + w - 14, 26):
                if rnd.random() < .55: d.rectangle([wx, wy, wx + 10, wy + 14], fill=rnd.choice([(0, 230, 255, 255), (255, 80, 200, 255), (255, 220, 90, 255)]))
        x += w + rnd.randint(4, 18)
    return im
def cover_crimson():
    im = vgrad([(0, (30, 0, 6)), (.5, (120, 6, 24)), (1, (10, 0, 4))])
    d = ImageDraw.Draw(im)
    # lightning bolts
    rnd = random.Random(3)
    bolts = Image.new('RGBA', (S, S)); bd = ImageDraw.Draw(bolts)
    for b in range(3):
        x = 380 + b * 230; y = 0; pts = [(x, y)]
        while y < 760:
            y += rnd.randint(50, 110); x += rnd.randint(-70, 70); pts.append((x, y))
        bd.line(pts, fill=(255, 240, 240, 255), width=10, joint='curve')
    g = bolts.filter(ImageFilter.GaussianBlur(26))
    tint = Image.new('RGBA', (S, S), (255, 40, 60, 255)); tint.putalpha(g.convert('L'))
    im = Image.alpha_composite(im.convert('RGBA'), tint); im = Image.alpha_composite(im, bolts)
    d = ImageDraw.Draw(im)
    # static scanlines
    for y in range(0, S, 9): d.line([(0, y), (S, y)], fill=(0, 0, 0, 60), width=2)
    # mountains
    d.polygon([(0, 900), (220, 700), (420, 860), (640, 640), (880, 850), (1040, 720), (1200, 880), (1200, 1200), (0, 1200)], fill=(8, 0, 3, 255))
    return im
def cover_violet():
    im = vgrad([(0, (16, 4, 40)), (.6, (70, 20, 120)), (1, (10, 30, 70))])
    im = im.convert('RGBA'); d = ImageDraw.Draw(im)
    # planet with ring
    cx, cy, r = 600, 520, 270
    planet = Image.new('RGBA', (S, S)); pd = ImageDraw.Draw(planet)
    for i in range(r, 0, -3):
        t = i / r
        pd.ellipse([cx - i, cy - i, cx + i, cy + i], fill=lerp((250, 200, 255), (90, 30, 160), t) + (255,))
    # shading on the lower right
    shade = Image.new('RGBA', (S, S)); sd = ImageDraw.Draw(shade)
    sd.ellipse([cx - r + 90, cy - r + 90, cx + r + 90, cy + r + 90], fill=(10, 0, 30, 170))
    mask = Image.new('L', (S, S)); ImageDraw.Draw(mask).ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
    planet.paste(shade, (0, 0), Image.composite(shade.convert('L'), Image.new('L', (S, S)), mask))
    ring = Image.new('RGBA', (S, S)); rd = ImageDraw.Draw(ring)
    for k, (w, col) in enumerate([(46, (0, 230, 255, 230)), (22, (255, 120, 240, 230)), (8, (255, 255, 255, 240))]):
        rd.ellipse([cx - 470, cy - 130, cx + 470, cy + 130], outline=col, width=w)
    ring = ring.rotate(-18, center=(cx, cy), resample=Image.BICUBIC)
    back = ring.copy(); front = ring.copy()
    # back half = top part of ring, front half = bottom part
    bm = Image.new('L', (S, S)); ImageDraw.Draw(bm).rectangle([0, 0, S, cy - 10], fill=255)
    back.putalpha(Image.composite(back.convert('L'), Image.new('L', (S, S)), bm))
    fm = Image.new('L', (S, S)); ImageDraw.Draw(fm).rectangle([0, cy - 10, S, S], fill=255)
    front.putalpha(Image.composite(front.convert('L'), Image.new('L', (S, S)), fm))
    im = Image.alpha_composite(im, back); im = Image.alpha_composite(im, planet); im = Image.alpha_composite(im, front)
    rnd = random.Random(11); d = ImageDraw.Draw(im)
    for i in range(160):
        x, y = rnd.randint(0, S), rnd.randint(0, S); s = rnd.choice([2, 3, 4, 6])
        if (x - cx) ** 2 + (y - cy) ** 2 < (r + 10) ** 2: continue
        d.ellipse([x, y, x + s, y + s], fill=(255, 255, 255, rnd.randint(120, 255)))
    return im
def cover_aurora():
    im = vgrad([(0, (2, 8, 24)), (.55, (4, 30, 50)), (1, (2, 6, 16))])
    im = im.convert('RGBA')
    aur = Image.new('RGBA', (S, S)); ad = ImageDraw.Draw(aur)
    cols = [(0, 255, 170), (0, 200, 255), (140, 80, 255), (0, 255, 200)]
    for k in range(4):
        pts = []
        for x in range(0, S + 20, 20):
            y = 330 + k * 70 + 120 * math.sin(x / 190 + k * 1.3) + 40 * math.sin(x / 61 + k)
            pts.append((x, y))
        for j, (x, y) in enumerate(pts):
            h = 260 + 80 * math.sin(x / 130 + k)
            ad.line([(x, y), (x, y + h)], fill=cols[k] + (70,), width=22)
    aur = aur.filter(ImageFilter.GaussianBlur(18))
    im = Image.alpha_composite(im, aur)
    d = ImageDraw.Draw(im)
    rnd = random.Random(5)
    for i in range(220):
        x, y = rnd.randint(0, S), rnd.randint(0, 700); s = rnd.choice([2, 3, 4])
        d.ellipse([x, y, x + s, y + s], fill=(255, 255, 255, rnd.randint(90, 240)))
    # snowy mountains + reflection
    d.polygon([(0, 880), (180, 720), (330, 820), (520, 650), (760, 840), (930, 700), (1200, 860), (1200, 960), (0, 960)], fill=(6, 14, 30, 255))
    d.polygon([(520, 650), (470, 720), (560, 705), (600, 740), (640, 700)], fill=(200, 240, 255, 230))
    d.rectangle([0, 960, S, S], fill=(3, 12, 28, 255))
    for y in range(960, S, 14): d.line([(0, y), (S, y)], fill=(0, 200, 220, 40), width=3)
    return im

COVERS = [
    (cover_skyline, 'NEON SKYLINE', 'SAMPLE ARTIST', (255, 255, 255), (0, 240, 255)),
    (cover_crimson, 'CRIMSON STATIC', 'DEMO COLLECTIVE', (255, 255, 255), (255, 80, 90)),
    (cover_violet, 'VIOLET HOURS', 'SAMPLE ARTIST', (255, 255, 255), (0, 230, 255)),
    (cover_aurora, 'AURORA DRIVE', 'PLACEHOLDER', (255, 255, 255), (0, 255, 190)),
]
for i, (fn, title, artist, tc, ac) in enumerate(COVERS):
    im = fn()
    # bottom gradient for readable text
    ov = Image.new('RGBA', (S, S)); od = ImageDraw.Draw(ov)
    for y in range(860, S):
        od.line([(0, y), (S, y)], fill=(0, 0, 0, int(190 * (y - 860) / (S - 860))))
    im = Image.alpha_composite(im, ov)
    d = ImageDraw.Draw(im)
    size = 118
    f = font('Orbitron-VariableFont_wght.ttf' if os.path.exists(F + 'Orbitron-VariableFont_wght.ttf') else 'orbitron-var.ttf', size)
    while d.textlength(title, font=f) > S - 140: size -= 4; f = font('orbitron-var.ttf', size)
    d.text((70, 930), title, font=f, fill=tc + (255,), stroke_width=3, stroke_fill=(0, 0, 0, 200))
    fa = font('Rajdhani-Bold.ttf', 62)
    d.text((74, 1070), artist, font=fa, fill=ac + (255,))
    fb = font('Rajdhani-Bold.ttf', 40)
    d.text((S - 70, 80), 'BGS · AURASONIC', font=fb, fill=(255, 255, 255, 220), anchor='ra')
    # thin frame
    d.rectangle([22, 22, S - 23, S - 23], outline=(255, 255, 255, 90), width=4)
    im.convert('RGB').resize((600, 600), Image.LANCZOS).save(f'{OUT}/cover-{i}.png', optimize=True)
    print(i, os.path.getsize(f'{OUT}/cover-{i}.png') // 1024, 'KB')


# ---- branded placeholder shown by the overlays when the current track has no art ----
from PIL import Image, ImageDraw, ImageFont, ImageFilter
S = 600
F = ROOT + '/public/fonts/'
im = Image.new('RGBA', (S, S), (7, 8, 16, 255))
d = ImageDraw.Draw(im)
for y in range(S):
    t = y / S
    d.line([(0, y), (S, y)], fill=(int(10 + 20 * t), int(10 + 8 * t), int(30 + 40 * t), 255))
gl = Image.new('RGBA', (S, S)); gd = ImageDraw.Draw(gl)
gd.ellipse([90, 90, 510, 510], outline=(0, 127, 255, 255), width=14)
gd.ellipse([130, 130, 470, 470], outline=(223, 0, 255, 220), width=6)
im = Image.alpha_composite(im, gl.filter(ImageFilter.GaussianBlur(22))); im = Image.alpha_composite(im, gl)
d = ImageDraw.Draw(im)
f = ImageFont.truetype(F + 'orbitron-var.ttf', 150)
d.text((S / 2, S / 2 - 18), 'BGS', font=f, fill=(255, 255, 255, 255), anchor='mm', stroke_width=2, stroke_fill=(0, 127, 255, 255))
f2 = ImageFont.truetype(F + 'Rajdhani-Bold.ttf', 40)
d.text((S / 2, S / 2 + 95), 'AURASONIC', font=f2, fill=(200, 230, 255, 230), anchor='mm')
d.rectangle([16, 16, S - 17, S - 17], outline=(255, 255, 255, 60), width=3)
im.convert('RGB').save(f'{OUT}/bgs-placeholder.png', optimize=True)
