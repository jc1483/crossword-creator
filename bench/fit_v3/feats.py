import json, sys, math, collections
def runs_of(g, N):
    out = []
    for d in (0, 1):
        for a in range(N):
            b = 0
            while b < N:
                ch = g[a][b] if d == 0 else g[b][a]
                if not ch: b += 1; continue
                s = b; w = ''
                while b < N and (g[a][b] if d == 0 else g[b][a]): w += (g[a][b] if d == 0 else g[b][a]); b += 1
                if len(w) >= 2: out.append((w, a if d == 0 else s, s if d == 0 else a, d))
    return out
def extra(rows):
    N = len(rows); g = [[(c if c != '.' else None) for c in r] for r in rows]
    L = lambda r, c: 0 <= r < N and 0 <= c < N and g[r][c]
    ents = runs_of(g, N)
    cap = set()
    for w, r, c, d in ents:
        for rr, cc in ((r - d, c - (1 - d)), (r + d * len(w), c + (1 - d) * len(w))):
            if 0 <= rr < N and 0 <= cc < N: cap.add((rr, cc))
    letters = sum(1 for r in range(N) for c in range(N) if g[r][c])
    f = dict(letters=letters, nwords=len([e for e in ents]), meanlen=sum(len(e[0]) for e in ents) / max(1, len(ents)),
             long9=sum(len(e[0]) >= 9 for e in ents), caps=len(cap))
    # per theme letter needing a crossing: room for the crossing run
    need = short = edge = blocked = 0; room = []
    for r in range(N):
        for c in range(N):
            if not g[r][c]: continue
            for dr, dc in ((1, 0), (0, 1)):
                if L(r - dr, c - dc) or L(r + dr, c + dc): continue
                need += 1
                lo = 0
                while True:
                    rr, cc = r - dr * (lo + 1), c - dc * (lo + 1)
                    if not (0 <= rr < N and 0 <= cc < N) or (rr, cc) in cap: break
                    lo += 1
                hi = 0
                while True:
                    rr, cc = r + dr * (hi + 1), c + dc * (hi + 1)
                    if not (0 <= rr < N and 0 <= cc < N) or (rr, cc) in cap: break
                    hi += 1
                span = lo + hi + 1; room.append(span)
                if span < 3: blocked += 1
                elif span <= 4: short += 1
                # nearest other theme letter along the crossing line (forces the crossing word through/against it)
                if (dr and (r <= 1 or r >= N - 2)) or (dc and (c <= 1 or c >= N - 2)): edge += 1
    f.update(need=need, need_frac=need / max(1, letters), short_room=short, blocked=blocked, edge_need2=edge,
             room_mean=sum(room) / max(1, len(room)), room_p10=sorted(room)[len(room) // 10] if room else 0)
    # gaps of 1 or 2 empty squares between theme letters in a line (they force 3-letter words or black squares)
    gap1 = gap2 = 0
    for d in (0, 1):
        for a in range(N):
            line = [(g[a][b] if d == 0 else g[b][a]) for b in range(N)]
            idx = [i for i, ch in enumerate(line) if ch]
            for x, y in zip(idx, idx[1:]):
                if y - x == 2: gap1 += 1
                elif y - x == 3: gap2 += 1
    f.update(gap1=gap1, gap2=gap2)
    # parallel adjacency: letters with a theme letter directly beside them (across neighbour in a down word etc.)
    side = sum(1 for r in range(N) for c in range(N) if g[r][c] and ((L(r, c - 1) or L(r, c + 1)) and (L(r - 1, c) or L(r + 1, c))))
    f['both_dirs'] = side
    # empty area: largest empty square and number of empty cells far (>=3) from any theme letter
    far = 0
    for r in range(N):
        for c in range(N):
            if g[r][c]: continue
            if not any(L(r + i, c + j) for i in range(-2, 3) for j in range(-2, 3)): far += 1
    f['far_empty'] = far
    # congestion: max letters in any 5x5 window; spread: std of letters per quadrant
    f['cong5'] = max(sum(1 for i in range(r, r + 5) for j in range(c, c + 5) if g[i][j]) for r in range(N - 4) for c in range(N - 4))
    q = [sum(1 for i in range(a, a + N // 2) for j in range(b, b + N // 2) if g[i][j]) for a in (0, N - N // 2) for b in (0, N - N // 2)]
    m = sum(q) / 4; f['quad_sd'] = (sum((x - m) ** 2 for x in q) / 4) ** .5
    # theme-theme crossings
    cov = collections.Counter()
    for w, r, c, d in ents:
        for i in range(len(w)): cov[(r + d * i, c + (1 - d) * i)] += 1
    f['xings'] = sum(1 for v in cov.values() if v > 1)
    # rare letters needing crossing
    f['rare_need'] = 0
    for r in range(N):
        for c in range(N):
            ch = g[r][c]
            if ch and ch in 'jqxzkvwyfbg':
                if not (L(r - 1, c) or L(r + 1, c)) or not (L(r, c - 1) or L(r, c + 1)): f['rare_need'] += 1
    return f
F = sys.argv[1]; d = json.load(open(F)); r = d['results']
out = []
for L_ in r['layouts']:
    costs = [c['cost'] for c in (L_.get('probe'), L_.get('full')) if c]
    if L_.get('best') and L_['best']['wipe'] < 999: costs.append(L_['best']['wipe'] + 5 * L_['best']['dead'])
    if not costs or not L_.get('features'): continue
    row = dict(L_['features']); row.update(extra(L_['rows']))
    row.update(cost=min(costs), probe=(L_['probe'] or {}).get('cost'), full=(L_.get('full') or {}).get('cost'),
               best=(L_['best']['wipe'] + 5 * L_['best']['dead']) if L_.get('best') else None, family=L_['family'], src=L_['src'], id=L_['id'])
    out.append(row)
json.dump(out, open('data.json', 'w'))
print(len(out), 'rows;', len(set(x['family'] for x in out)), 'families')
