# Clue suggestions from the full English Wiktionary (kaikki.org wiktextract JSONL, CC BY-SA 4.0 / GFDL): like gen_wk.py, plus proper
# names, abbreviations and phrases. usage: gen_kk.py ENGLISH.jsonl WORDS.tsv OUT.tsv [minscore]
import json, re, sys, html
SRC, WORDS, OUT = sys.argv[1:4]; MINS = int(sys.argv[4]) if len(sys.argv) > 4 else 0
words = {}
for line in open(WORDS):
    w, s = line.rstrip('\n').split('\t'); words[w] = int(s)
col = lambda t: re.sub(r'[^a-z]', '', t.lower())
POS = {'noun': 'Noun', 'verb': 'Verb', 'adj': 'Adjective', 'adv': 'Adverb', 'name': 'Proper noun', 'intj': 'Interjection', 'phrase': 'Phrase',
       'prep_phrase': 'Phrase', 'pron': 'Pronoun', 'prep': 'Preposition', 'conj': 'Conjunction', 'det': 'Determiner', 'num': 'Numeral',
       'contraction': 'Contraction', 'proverb': 'Phrase', 'abbrev': 'Noun', 'particle': 'Particle', 'article': 'Article'}
LABEL_TAGS = {'obsolete', 'archaic', 'rare', 'nonstandard', 'dialectal', 'misspelling', 'proscribed', 'pronunciation-spelling', 'eye-dialect'}
D = {}   # word -> [(pos, sense)], senses with a bad tag get it as a leading label so the filters below skip them
for line in open(SRC, encoding='utf-8'):
    e = json.loads(line)
    w, p = e.get('word', ''), POS.get(e.get('pos'))
    if not p or not w: continue
    if col(w) not in words and p != 'Verb': continue
    for s in e.get('senses', []):
        g = s.get('glosses') or []
        if not g: continue
        gl = g[-1] if len(g[-1]) >= 8 or len(g) == 1 else g[0]
        bad = sorted(set(s.get('tags', [])) & LABEL_TAGS)
        D.setdefault(w, []).append((p, ('(' + ', '.join(bad) + ') ' if bad else '') + gl))
def senses(k): return D.get(k, [])
BAD = re.compile(r'\b(obsolete|archaic|rare|nonstandard|dialectal|dialect|misspelling|eye dialect|pronunciation spelling|nonce)\b', re.I)
FORM = re.compile(r'^(?:\(([^)]*)\)\s*)?(.*)$')
# inflection tables from the dictionary's own form-of senses: past(dig) = dug, ...
past, ppl, ing, third = {}, {}, {}, {}
for w, e in D.items():
    if not re.fullmatch(r'[a-z]+', w): continue
    for pos, s in senses(w):
        if pos != 'Verb' or s.startswith('('): continue
        m = re.match(r'^simple past(?: tense)?(?: and past participle)? of ([a-z]+)$', s)
        if m: past.setdefault(m.group(1), w); ppl.setdefault(m.group(1), w) if 'participle' in s else None
        m = re.match(r'^past participle of ([a-z]+)$', s)
        if m: ppl.setdefault(m.group(1), w)
        m = re.match(r'^present participle(?: and gerund)? of ([a-z]+)$', s)
        if m: ing.setdefault(m.group(1), w)
        m = re.match(r'^third-person singular simple present indicative(?: form)? of ([a-z]+)$', s)
        if m: third.setdefault(m.group(1), w)
def tidy(d, pos):
    d = re.sub(r'\s+', ' ', d).strip()
    d = re.sub(r'^\(([^)]*)\)\s*', '', d)
    d = d.split(';')[0].strip()
    d = re.sub(r'\s*\([^)]*\)', '', d).strip()
    d = re.sub(r'\s*\[[^\]]*\]', '', d).strip()
    d = re.sub(r'^(a|an|the|any of (?:various|several|a number of))\s+', '', d, flags=re.I)
    if pos == 'Verb': d = re.sub(r'^to\s+', '', d, flags=re.I)
    d = d.rstrip('.,:; ')
    if pos == 'Verb': d = re.split(r',? or to ', d)[0]
    if len(d) > 70:   # cut before a comma or a trailing clause, keeping as much as fits
        cuts = [m.start() for m in re.finditer(r',| (?:that|which|who|whose|used|to|passing|with|in|for|from|by|when|where|especially|usually|often|as) ', d) if 12 <= m.start() <= 70]
        d = d[:max(cuts)].strip() if cuts else None
    if d: d = re.sub(r'(?:[ ,]+(?:or|and|a|an|the|of|in|with|to|for|by|as|at|on|from|especially|usually|often))+$', '', d).rstrip(',;: ')
    if not d or len(d) < 3: return None
    return d[0].upper() + d[1:]
def lemma_gloss(v, table):
    for pos, s in senses(v):
        if pos != 'Verb' or BAD.search(s[:40]) or re.search(r'\bof [a-z]+$', s) and re.match(r'^(simple|past|present|third|alternative|obsolete)', s): continue
        t = tidy(s, 'Verb')
        if not t: continue
        ws = t.split(' '); fi = table.get(ws[0].lower())
        if not fi: continue
        ws[0] = fi[0].upper() + fi[1:]
        for i in range(1, len(ws) - 1):
            if ws[i] in ('or', 'and') and ws[i + 1].lower() in table: ws[i + 1] = table[ws[i + 1].lower()]
        return ' '.join(ws)
    return None
def clues_for(k):
    out = []
    for pos, s in senses(k):
        lab = re.match(r'^\(([^)]*)\)', s)
        if lab and BAD.search(lab.group(1)): continue
        body = re.sub(r'^\(([^)]*)\)\s*', '', s)
        if re.match(r'^(misspelling|eye dialect|obsolete|archaic|pronunciation spelling)', body, re.I): continue
        m = re.match(r'^(?:abbreviation|initialism|acronym|contraction|clipping|short form|shortening|ellipsis) of ([^;.(),]+)', body, re.I)
        if m: out.append(m.group(1).strip()[0].upper() + m.group(1).strip()[1:] + ': Abbr.' if not body.lower().startswith(('clipping', 'shortening', 'ellipsis')) else m.group(1).strip()[0].upper() + m.group(1).strip()[1:] + ', for short'); continue
        m = re.match(r'^(comparative|superlative) (?:form )?of ([a-z-]+)', body)
        if m: out.append(('More ' if m.group(1) == 'comparative' else 'Most ') + m.group(2)); continue
        m = re.match(r'^(?:dated|alternative|archaic|obsolete|british|us|uk|nonstandard)?\s*(?:spelling|form) of ([a-z -]+)', body, re.I)
        if m:
            tgt = m.group(1).strip()
            if body.lower().startswith('dated'): out.append(tgt[0].upper() + tgt[1:] + ', old-style')
            elif body.lower().startswith(('british', 'uk')): out.append(tgt[0].upper() + tgt[1:] + ', in Britain')
            else: out.append(tgt[0].upper() + tgt[1:] + ': Var.')
            continue
        m = re.match(r'^plural of [a-z-]+(?:;\s*(.+))?$', body)
        if m:
            if m.group(1): t = tidy(m.group(1), 'X'); out.append(t) if t else None
            continue
        m = re.match(r'^(simple past(?: tense)?(?: and past participle)?|past participle|present participle(?: and gerund)?|third-person singular simple present indicative(?: form)?) of ([a-z]+)', body)
        if m:
            kind = m.group(1); v = m.group(2)
            t = lemma_gloss(v, ing if kind.startswith('present') else third if kind.startswith('third') else past if kind.startswith('simple') else ppl)
            if t: out.append(t)
            continue
        if re.search(r'\b(?:form|spelling|plural|participle|tense) of\b', body[:60]): continue
        if re.match(r'^(?:a|an)?\s*(?:surname|placename|place name|habitational surname|patronymic surname)\b', body, re.I): continue
        t = tidy(body, pos)
        if t: out.append(t)
    return out
def ok(c, ans):
    if c.endswith(': Abbr.') or c.endswith(', for short'):
        return ans not in re.findall(r'[a-z]+', c.lower()) and len(col(c)) > len(ans)
    cc = col(c)
    if not cc or ans in cc: return False
    for cw in re.findall(r'[a-z]+', c.lower()):
        if cw == ans or cw.startswith(ans) or (ans.startswith(cw) and len(cw) >= max(4, len(ans) - 3)): return False
    return True
n = 0
with open(OUT, 'w') as f:
    keys = {}
    for k in D:
        c = col(k)
        if c in words: keys.setdefault(c, []).append(k)
    for c in keys: keys[c].sort(key=lambda k: (k != c, k.lower() != k, k))
    for ans, sc in words.items():
        if sc < MINS or ans not in keys: continue
        seen, res = set(), []
        for c in [c for k in keys[ans] for c in clues_for(k)]:
            if c and c.lower() not in seen and ok(c, ans) and len(c) <= 80: seen.add(c.lower()); res.append(c)
            if len(res) == 4: break
        if res: f.write(ans + '\t' + '\t'.join(res) + '\n'); n += 1
print(n, 'answers with Wiktionary suggestions;', len(past), 'past forms known')
