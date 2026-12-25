# Merge clue suggestion files (answer<TAB>clue...), keeping up to 4 per answer and dropping duplicates. Default: take turns between the
# sources. With --priority (first argument): all of the first source's suggestions, then the next source's, and so on.
# usage: merge.py [--priority] OUT SRC1 SRC2 ...
import sys, re
prio = sys.argv[1] == '--priority'
args = sys.argv[2:] if prio else sys.argv[1:]
out, srcs = args[0], args[1:]
C = []
for f in srcs:
    d = {}
    for l in open(f, encoding='utf-8'):
        p = l.rstrip('\n').split('\t'); d[p[0]] = p[1:]
    C.append(d)
keys = sorted(set().union(*C))
norm = lambda c: re.sub(r'[^a-z ]', '', c.lower()).strip()
with open(out, 'w', encoding='utf-8') as f:
    for k in keys:
        lists = [d.get(k, []) for d in C]; res, seen = [], set()
        order = [c for L in lists for c in L] if prio else [L[i] for i in range(max(map(len, lists))) for L in lists if i < len(L)]
        for c in order:
            if norm(c) not in seen: seen.add(norm(c)); res.append(c)
        f.write(k + '\t' + '\t'.join(res[:4]) + '\n')
print(len(keys), 'answers')
