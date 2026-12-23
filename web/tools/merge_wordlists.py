#!/usr/bin/env python3
"""Supplement the Crossword Nexus collaborative word list with other free scored lists, rescored onto one common
scale with Grawlix's default rules (https://github.com/jkugelman/grawlix, site/src/core/constants.js; MIT):
  60 good, 50 average (dictionary words), 40 okay in moderation, 30 not good, 20 junk, 10 offensive, 0 gibberish.
Words already in the base list keep their base score ("base list first"); a new word takes the highest rescored score
among the supplements. Entries are normalised to lowercase letters only (spaces and punctuation dropped).
usage: merge_wordlists.py BASE.dict OUT.dict [--kugelman F] [--nediger F] [--broda F] [--stwl F]"""
import sys, re, collections
def read(fn):
    for line in open(fn, encoding='utf-8', errors='ignore'):
        p = line.rstrip('\n').split(';')
        if len(p) < 2: continue
        try: s = int(p[1])
        except ValueError: continue
        w = re.sub(r'[^a-z]', '', p[0].lower())
        if w: yield w, s
# Grawlix default rescoring rules (first matching rule wins); L = normalised length
def nediger(s, L):
    if L <= 2: return {99: 40, 51: 30, 25: 20}.get(s)
    if s == 99 and L >= 8: return 60
    return {99: 50, 51: 50, 49: 10, 25: 40}.get(s)
def broda(s, L): return 60 if 76 <= s <= 100 and L >= 7 else (20 if 0 <= s <= 100 else None)
def stwl(s, L): return 50 if s >= 50 else 30 if s >= 40 else 20 if s >= 30 else 0 if s >= 1 else 10
def kugelman(s, L): return s                       # already on the common scale
RULES = {'kugelman': kugelman, 'nediger': nediger, 'broda': broda, 'stwl': stwl}
base_fn, out_fn = sys.argv[1], sys.argv[2]; args = sys.argv[3:]
base = {}
for w, s in read(base_fn): base[w] = max(s, base.get(w, -1))
sup, src = {}, {}
for i in range(0, len(args), 2):
    name = args[i].lstrip('-'); rule = RULES[name]
    for w, s in read(args[i + 1]):
        r = rule(s, len(w))
        if r is None or w in base: continue
        if r > sup.get(w, -1): sup[w], src[w] = r, name
merged = dict(base); merged.update(sup)
with open(out_fn, 'w') as f:
    for w in sorted(merged): f.write(f'{w};{merged[w]}\n')
ok = lambda d: sum(1 for w, s in d.items() if s >= 50 and 3 <= len(w) <= 25)
print(f'base: {len(base):,} entries, {ok(base):,} scored 50+ (3-25 letters)')
by = collections.Counter(src[w] for w, s in sup.items() if s >= 50 and 3 <= len(w) <= 25)
print(f'added: {len(sup):,} new entries, {ok(sup):,} of them 50+:', ', '.join(f'{k} {v:,}' for k, v in by.most_common()))
L = collections.Counter(len(w) for w, s in sup.items() if s >= 50 and 3 <= len(w) <= 25)
print('new 50+ by length:', ' '.join(f'{k}:{L[k]}' for k in range(3, 16)))
print(f'merged: {ok(merged):,} scored 50+')
