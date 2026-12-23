#!/usr/bin/env python3
# mkalt.py LAYDIR -> writes LAYDIR/alt.txt (THEMEALT file) and LAYDIR/dalt.txt (d.txt + every family word); prints the variable entries
import sys, os
LD = sys.argv[1]; fams = [l.split() for l in open('/tmp/i4/famx.txt')]
G = [l.split() for l in open(os.path.join(LD, 'g.txt'))]; N = len(G)
ents = []
for d in (0, 1):
    for a in range(N):
        b = 0
        while b < N:
            cell = (lambda k: (a, k)) if d == 0 else (lambda k: (k, a))
            if G[cell(b)[0]][cell(b)[1]] == '.': b += 1; continue
            s = b
            while b < N and G[cell(b)[0]][cell(b)[1]] != '.': b += 1
            if b - s >= 3:
                cs = [cell(k) for k in range(s, b)]
                ents.append((''.join(G[r][c] for r, c in cs).lower(), d, cs))
var = []
for w, d, cs in ents:
    alts = sorted({x for f in fams if w in f for x in f if x != w and len(x) == len(w)})
    if alts: var.append((w, d, cs, alts))
fixed_cells = {c for w, d, cs in ents if w not in [v[0] for v in var] for c in cs}
with open(os.path.join(LD, 'alt.txt'), 'w') as f:
    for w, d, cs, alts in var:
        f.write(f"S {cs[0][0]} {cs[0][1]} {d} {w} {' '.join(alts)}\n")
        for r, c in cs:
            if (r, c) not in fixed_cells: f.write(f"O {r} {c}\n")
words = {x for f in fams for x in f}
dsrc = os.path.join(LD, 'd.txt')
with open(os.path.join(LD, 'dalt.txt'), 'w') as f:
    f.write(open(dsrc).read()); f.write('\n'.join(sorted(words)) + '\n')
print(LD, len(var), 'variable:', ', '.join(f"{w}->{'/'.join(a)}" for w, d, cs, a in var))
