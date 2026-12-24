# Clue suggestions from Open English WordNet (CC BY 4.0): for each answer in our word list, up to 4 clues, alternating a synonym and a
# short definition over the word's senses in WordNet order. Inflected answers (plural / -s, -ed, -ing) get inflected synonyms that are
# themselves in the word list. A clue never contains the answer (or the answer inside it).
import pickle, re, sys, json, gzip
entries, syn = pickle.load(open('wn.pkl','rb'))
words = {}   # answer -> score (main + extra lists, the app's merge)
for line in open(sys.argv[1]):
    w, s = line.rstrip('\n').split('\t'); words[w] = int(s)
MINS = int(sys.argv[3]) if len(sys.argv) > 3 else 40
col = lambda t: re.sub(r'[^a-z]', '', t.lower())
bykey = {}
for lemma, senses in entries.items():
    k = col(lemma)
    if 2 <= len(k) <= 21: bykey.setdefault(k, []).append((lemma, senses))
def clean_def(d, pos):
    d = re.sub(r'^\([^)]*\)\s*', '', d.strip())          # leading domain label "(genetics) "
    d = d.split(';')[0].strip()
    d = re.sub(r'\s*\([^)]*\)', '', d).strip()           # other parentheticals
    if pos == 'n': d = re.sub(r'^(a|an|the)\s+', '', d, flags=re.I)
    d = d.rstrip('.,: ')
    if len(d) > 70:                                      # too long: keep the part before the first comma, if it says enough
        head = d.split(',')[0].strip()
        d = head if 12 <= len(head) <= 70 else None
    if not d: return None
    return d[0].upper() + d[1:]
def ok(clue, ans):
    c = col(clue)
    if not c or ans in c: return False
    for cw in re.findall(r"[a-z]+", clue.lower()):
        if cw == ans or cw.startswith(ans) or (ans.startswith(cw) and len(cw) >= max(4, len(ans) - 3)): return False
    return True
def cap(m): m = m.replace('_', ' '); return m[0].upper() + m[1:] if m[:1].islower() else m
def plural(w):
    if re.search(r'[^aeiou]y$', w): return w[:-1] + 'ies'
    if re.search(r'(s|x|z|ch|sh)$', w): return w + 'es'
    return w + 's'
def past(w):
    if w.endswith('e'): return w + 'd'
    if re.search(r'[^aeiou]y$', w): return w[:-1] + 'ied'
    return w + 'ed'
def ing(w):
    if w.endswith('ie'): return w[:-2] + 'ying'
    if w.endswith('e') and not w.endswith('ee'): return w[:-1] + 'ing'
    return w + 'ing'
INF = {'s': plural, 'ed': past, 'ing': ing}
def inflect_member(m, kind):     # inflect the last word of a member; keep only if the result is a known answer
    parts = m.replace('_', ' ').split(' ')
    parts[-1] = INF[kind](parts[-1]); out = ' '.join(parts)
    return out if col(out) in words else None
def suggestions(ans):
    cands = []   # (lemma senses, inflection kind or None)
    if ans in bykey: cands.append((bykey[ans], None))
    for kind, bases in (('s', [ans[:-1], ans[:-2], ans[:-3] + 'y' if ans.endswith('ies') else None]),
                        ('ed', [ans[:-1], ans[:-2], ans[:-3] + 'y' if ans.endswith('ied') else None]),
                        ('ing', [ans[:-3], ans[:-3] + 'e'])):
        if not ans.endswith(kind if kind != 's' else 's'): continue
        for b in bases:
            if b and b in bykey and INF[kind](b) == ans: cands.append((bykey[b], kind)); break
    out, seen = [], set()
    def add(c):
        if c and ok(c, ans) and c.lower() not in seen and len(out) < 4: seen.add(c.lower()); out.append(c)
    for lemmas, kind in cands:
        rows = []
        for lemma, senses in lemmas:
            for pos, sid in senses:
                if kind in ('ed', 'ing') and pos != 'v': continue
                if kind == 's' and pos not in ('n', 'v'): continue
                rows.append((lemma, pos, sid))
        for lemma, pos, sid in rows[:6]:
            if sid not in syn: continue
            d, members, _, _ = syn[sid]
            for m in members:
                if col(m) == col(lemma): continue
                if kind: m = inflect_member(m, kind)
                if m and len(m) <= 25: add(cap(m)); break
            if not kind: add(clean_def(d, pos))
            elif pos == 'v':
                cd = clean_def(d, pos)
                if cd:
                    first, _, rest = cd.partition(' '); fi = INF[kind](first.lower())
                    if fi in words: add((fi[0].upper() + fi[1:] + (' ' + rest if rest else '')))
            for hid in (syn[sid][3] if len(syn[sid]) > 3 else [])[:1]:   # broader term ("Bird of prey" for OWL)
                if hid in syn and syn[hid][1]:
                    hm = syn[hid][1][0]
                    if kind: hm = inflect_member(hm, kind) if kind == 's' and pos == 'n' else None
                    if hm and len(hm) <= 25 and len(out) < 3: add(cap(hm))
            if len(out) >= 4: break
        if len(out) >= 4: break
    return out
if __name__ == '__main__':
    out = {}
    for w, s in words.items():
        if s < MINS or not (3 <= len(w) <= 21): continue
        sg = suggestions(w)
        if sg: out[w] = sg
    with open(sys.argv[2], 'w') as f:
        for w in sorted(out): f.write(w + '\t' + '\t'.join(c.replace('\t', ' ') for c in out[w]) + '\n')
    print(len(out), 'answers with suggestions')
