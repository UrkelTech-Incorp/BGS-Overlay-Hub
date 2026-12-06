"""Minimal BVH parser + forward kinematics (numpy). Used offline to bake CMU mocap
into compact JSON joint-position tracks for the Neon Suit / Electric Duo overlays."""
import numpy as np, re

class Joint:
    def __init__(s, name, parent):
        s.name, s.parent, s.offset, s.channels, s.children = name, parent, np.zeros(3), [], []

def parse(path):
    toks = open(path).read().split()
    i = 0; joints = []; stack = []; cur = None
    while toks[i] != 'MOTION':
        t = toks[i]
        if t in ('ROOT', 'JOINT'):
            j = Joint(toks[i+1], stack[-1] if stack else None); joints.append(j)
            if j.parent: j.parent.children.append(j)
            cur = j; i += 2; continue
        if t == 'End':
            j = Joint(cur.name + '_end', cur); j.end = True; joints.append(j)
            cur = j; i += 2; continue
        if t == '{': stack.append(cur); i += 1; continue
        if t == '}':
            stack.pop(); cur = stack[-1] if stack else None; i += 1; continue
        if t == 'OFFSET':
            cur.offset = np.array([float(x) for x in toks[i+1:i+4]]); i += 4; continue
        if t == 'CHANNELS':
            n = int(toks[i+1]); cur.channels = toks[i+2:i+2+n]; i += 2 + n; continue
        i += 1
    i += 1
    nf = int(toks[i+1]); ft = float(toks[i+4]); i += 5
    data = np.array(toks[i:], dtype=np.float64)
    nch = sum(len(j.channels) for j in joints)
    data = data[:nf*nch].reshape(nf, nch)
    return joints, data, ft

def rot(axis, deg):
    a = np.radians(deg); c, s = np.cos(a), np.sin(a)
    n = a.shape[0]; R = np.zeros((n, 3, 3)); R[:, 0, 0] = R[:, 1, 1] = R[:, 2, 2] = 1
    if axis == 'X': R[:,1,1]=c; R[:,1,2]=-s; R[:,2,1]=s; R[:,2,2]=c
    if axis == 'Y': R[:,0,0]=c; R[:,0,2]=s; R[:,2,0]=-s; R[:,2,2]=c
    if axis == 'Z': R[:,0,0]=c; R[:,0,1]=-s; R[:,1,0]=s; R[:,1,1]=c
    return R

def fk(joints, data):
    """Returns dict name -> (nf,3) world positions."""
    nf = data.shape[0]; col = 0; out = {}; G = {}
    for j in joints:
        R = np.tile(np.eye(3), (nf, 1, 1)); T = np.tile(j.offset, (nf, 1))
        for ch in j.channels:
            v = data[:, col]; col += 1
            if ch.endswith('position'): T = T.copy(); T[:, 'XYZ'.index(ch[0])] = v + (0 if j.parent is None else j.offset['XYZ'.index(ch[0])])
            else: R = R @ rot(ch[0], v)
        if j.parent is None:
            Gr, Gp = R, T
        else:
            PR, PP = G[j.parent.name]
            Gp = PP + np.einsum('nij,nj->ni', PR, T); Gr = PR @ R
        G[j.name] = (Gr, Gp); out[j.name] = Gp
    return out
