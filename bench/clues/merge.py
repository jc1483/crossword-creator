# Merge clue suggestion files (answer<TAB>clue...): take turns between the sources, drop duplicates, keep up to 4 per answer.
import sys, re
srcs = sys.argv[2:]; out = sys.argv[1]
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
        for i in range(max(map(len, lists))):
            for L in lists:
                if i < len(L) and norm(L[i]) not in seen: seen.add(norm(L[i])); res.append(L[i])
        f.write(k + '\t' + '\t'.join(res[:4]) + '\n')
print(len(keys), 'answers')
