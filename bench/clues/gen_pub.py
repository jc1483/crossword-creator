# Clue suggestions from published crosswords (Berkeley CrosswordQA train.csv: ~6.4M clue/answer pairs from the NYT and other papers;
# the clues are the publishers' writing, so this file stays out of the public repo). For each answer in the word list: the most
# repeated clues first (cryptic clues are rarely repeated), then the shortest; cross-references ("17-Across", starred/theme clues)
# and clues containing the answer are skipped. usage: gen_pub.py train.csv WORDS.tsv OUT.tsv [max per answer]
import csv, collections, re, sys
SRC, WORDS, OUT = sys.argv[1:4]; K = int(sys.argv[4]) if len(sys.argv) > 4 else 4
words = set(l.split('\t')[0] for l in open(WORDS))
col = lambda t: re.sub(r'[^a-z]', '', t.lower())
XREF = re.compile(r'\d+[- ]?(?:across|down)\b|\bstarred\b|\btheme\b|\bthis puzzle\b|\bcircled\b|\bshaded\b|\bsee \d|\(\d+(?:[,-]\d+)*\)\s*$', re.I)
ABBR = collections.Counter()   # words written with a period inside clues ("Fla. city"): a final period after them is part of the word
with open(SRC, newline='', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        for t in re.findall(r"([A-Za-z]+)\. (?=\S)", r['clue'] or ''): ABBR[t.lower()] += 1
ABBR = {w for w, n in ABBR.items() if n >= 30}
def norm(c):
    c = re.sub(r'\s+', ' ', c.replace('\u2019', "'").replace('\u201c', '"').replace('\u201d', '"')).strip()
    if len(c) > 2 and c[0] == "'" and c.endswith("'") : c = '"' + c[1:-1] + '"'
    c = re.sub(r'(?<=[a-z])\.(?=[a-z]{2})', '. ', c)
    c = re.sub(r'(?<=[A-Za-z]{3})\.(["\'])$', r'\1', c)
    m = re.search(r'([A-Za-z.]+)\.$', c)
    if c.endswith('.') and not c.endswith('...') and not (m and ('.' in m.group(1) or m.group(1).lower() in ABBR)): c = c[:-1]
    return c
PUNCT = lambda c: sum(ch in "'-\".,!?:;()" for ch in c)
cnt = collections.defaultdict(collections.Counter); form = {}
with open(SRC, newline='', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        a = col(r['answer'] or ''); c = (r['clue'] or '').strip()
        if a not in words or not c or len(c) > 80 or XREF.search(c): continue
        n = norm(c); k = re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9_ ]', '', re.sub(r'_+', ' _ ', n.lower()))).strip()
        if not n or a in col(n): continue
        if any(w == a or (len(w) >= 4 and (w.startswith(a) or a.startswith(w) and len(w) >= len(a) - 2)) for w in re.findall(r'[a-z]+', n.lower())): continue
        cnt[a][k] += 1; form.setdefault((a, k), collections.Counter())[n] += 1
with open(OUT, 'w', encoding='utf-8') as f:
    for a in sorted(cnt):
        best = sorted(cnt[a].items(), key=lambda kv: (-kv[1], len(kv[0]), kv[0]))[:K]
        pick = lambda a, k: max(form[(a, k)].items(), key=lambda fv: (PUNCT(fv[0]) > 0, fv[1], PUNCT(fv[0])))[0]   # keep blanks and punctuation
        f.write(a + '\t' + '\t'.join(pick(a, k)[0].upper() + pick(a, k)[1:] for k, _ in best) + '\n')
print(len(cnt), 'answers with published clues')
