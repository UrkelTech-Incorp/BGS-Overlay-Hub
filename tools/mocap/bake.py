#!/usr/bin/env python3
"""Bake CMU motion-capture BVH clips into public/mocap/clips.json.

Source: CMU Graphics Lab Motion Capture Database (http://mocap.cs.cmu.edu),
BVH conversion by B. Hahne (cgspeed), mirrored at github.com/una-dinosauria/cmu-mocap.
"The data used in this project was obtained from mocap.cs.cmu.edu.
 The database was created with funding from NSF EIA-0196217."
CMU places no restrictions on use (free for research and commercial use).

usage: python3 tools/mocap/bake.py /path/to/bvh_dir
Output: world-space joint positions (millimetres, model scale) at 30 fps, per clip,
plus an estimated tempo + beat frames used to time-warp the dance to the music."""
import sys, os, json, numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import bvh

J = ['Hips','LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase','RightUpLeg','RightLeg','RightFoot','RightToeBase',
     'LowerBack','Spine','Spine1','Neck','Neck1','Head','Head_end',
     'LeftShoulder','LeftArm','LeftForeArm','LeftHand','LeftHandIndex1',
     'RightShoulder','RightArm','RightForeArm','RightHand','RightHandIndex1']
MODEL_LEG = 0.913   # hip->knee->ankle length of the bundled rig (metres)
FPS = 30

# id, file(s), start s, end s, kind, description
CLIPS = [
  ('groove',  ['15_04'], 98.6, 103.2, 'solo', 'CMU 15_04 dance section (freestyle groove)'),
  ('twist',   ['15_04'], 110.9, 114.6, 'solo', 'CMU 15_04 "the Twist"'),
  ('patch',   ['15_04'], 118.2, 122.6, 'solo', 'CMU 15_04 "the Cabbage Patch"'),
  ('bounce',  ['15_05'], 98.6, 103.2, 'solo', 'CMU 15_05 dance section (bounce)'),
  ('lambada', ['55_02'], 0.6, 17.6, 'solo', 'CMU 55_02 lambada dance'),
  ('whirl',   ['55_01'], 0.5, 14.6, 'solo', 'CMU 55_01 dance, whirl'),
  ('salsa1',  ['60_01','61_01'], 0.6, 18.4, 'pair', 'CMU 60_01 + 61_01 salsa (recorded together)'),
  ('salsa2',  ['60_02','61_02'], 0.6, 17.2, 'pair', 'CMU 60_02 + 61_02 salsa (recorded together)'),
  ('salsa3',  ['60_03','61_03'], 0.6, 15.0, 'pair', 'CMU 60_03 + 61_03 salsa (recorded together)'),
]

def load(path):
    joints, data, ft = bvh.parse(path)
    P = bvh.fk(joints, data)
    step = max(1, round(1 / ft / FPS))
    out = np.stack([P[n] for n in J], 1)          # (nf, J, 3)
    # light smoothing then decimate 120 -> 30 fps
    k = np.ones(step) / step
    sm = np.apply_along_axis(lambda v: np.convolve(v, k, mode='same'), 0, out)
    return sm[::step], ft * step

def leg_len(X):
    f = X[1:min(len(X), 60)]
    i = {n: J.index(n) for n in J}
    L = lambda a, b: np.linalg.norm(f[:, i[a]] - f[:, i[b]], axis=1).mean()
    return (L('LeftUpLeg','LeftLeg') + L('LeftLeg','LeftFoot') + L('RightUpLeg','RightLeg') + L('RightLeg','RightFoot')) / 2

def facing(X):
    lat = X[:, J.index('LeftUpLeg')] - X[:, J.index('RightUpLeg')]
    lat += X[:, J.index('LeftArm')] - X[:, J.index('RightArm')]
    f = np.cross(lat, [0, 1, 0]); f[:, 1] = 0
    return f / (np.linalg.norm(f, axis=1, keepdims=True) + 1e-9)

def rot_y(X, a):
    c, s = np.cos(a), np.sin(a)
    R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    return X @ R.T

def smooth(v, n):
    if n < 2: return v
    pad = np.pad(v, ((n, n), (0, 0)), mode='edge'); k = np.ones(n) / n
    return np.stack([np.convolve(pad[:, d], k, mode='same')[n:-n] for d in range(v.shape[1])], 1)

def tempo(hipy):
    y = hipy - smooth(hipy[:, None], 30)[:, 0]
    y = smooth(y[:, None], 3)[:, 0]
    y = y - y.mean()
    ac = np.correlate(y, y, 'full')[len(y) - 1:]
    lo, hi = int(0.36 * FPS), int(0.86 * FPS)
    lag = lo + int(np.argmax(ac[lo:hi]))
    bpm = 60 * FPS / lag
    # beats = hip low points spaced ~lag apart
    beats = []; i = 0
    while i < len(y):
        seg = y[i:i + lag]
        if len(seg) < 3: break
        j = i + int(np.argmin(seg)); beats.append(j); i = j + max(3, int(lag * 0.6))
    return float(bpm), beats

def main(src):
    out = {'source': 'CMU Graphics Lab Motion Capture Database - mocap.cs.cmu.edu (BVH conversion by B. Hahne / cgspeed)',
           'license': 'CMU: free for research and commercial use, no restrictions. "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217."',
           'fps': FPS, 'units': 'mm', 'joints': J, 'clips': {}}
    for cid, files, t0, t1, kind, desc in CLIPS:
        tracks = []
        for f in files:
            X, dt = load(os.path.join(src, f + '.bvh'))
            X = X[int(t0 * FPS):int(t1 * FPS)]
            tracks.append(X * (MODEL_LEG / leg_len(X)))
        n = min(len(t) for t in tracks); tracks = [t[:n] for t in tracks]
        hips = np.stack([t[:, 0] for t in tracks]).mean(0)
        if kind == 'solo':
            fw = facing(tracks[0]).mean(0)
            a = -np.arctan2(fw[0], fw[2])         # rotate so the dancer faces the camera (+Z)
        else:
            d = (tracks[1][:, 0] - tracks[0][:, 0]).mean(0)
            a = np.arctan2(d[2], d[0])            # partners side by side along X (lead on the left)
        tracks = [rot_y(t, a) for t in tracks]
        hips = np.stack([t[:, 0] for t in tracks]).mean(0)
        # keep the dancers on their mark: remove slow travel (feet keep their local contact motion)
        drift = smooth(hips[:, [0, 2]], 3 * FPS)
        keep = 0.35
        for t in tracks:
            t[:, :, 0] -= (drift[:, 0] * (1 - keep) + hips[:, 0].mean() * keep)[:, None]
            t[:, :, 2] -= (drift[:, 1] * (1 - keep) + hips[:, 2].mean() * keep)[:, None]
            t[:, :, 1] -= min(t[:, J.index('LeftToeBase'), 1].min(), t[:, J.index('RightToeBase'), 1].min()) - 0.012
        bpm, beats = tempo(np.stack([t[:, 0, 1] for t in tracks]).mean(0))
        out['clips'][cid] = {'kind': kind, 'desc': desc, 'files': files, 'range': [t0, t1], 'frames': n,
                             'bpm': round(bpm, 1), 'beats': beats,
                             'dancers': [np.round(t * 1000).astype(int).reshape(-1).tolist() for t in tracks]}
        print(f'{cid:8s} {kind} frames={n} bpm={bpm:.1f} beats={len(beats)} travel={np.ptp(tracks[0][:,0,0]):.2f}x{np.ptp(tracks[0][:,0,2]):.2f}m')
    dst = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'mocap', 'clips.json')
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    json.dump(out, open(dst, 'w'), separators=(',', ':'))
    print(dst, os.path.getsize(dst) // 1024, 'KB')

if __name__ == '__main__': main(sys.argv[1] if len(sys.argv) > 1 else '/tmp/mocap')
