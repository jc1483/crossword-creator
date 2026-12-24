# Which Crossword Nexus words scored exactly 50 do other lists or word frequency rate higher? (2026-12-23)
# Needs: pip install wordfreq; Spread the Word(list) (user file, CC BY-NC-SA, not committed) at the path below; git clones of
# jkugelman/wordlist (/tmp/kug) and bewilderingly/nediger-list (/tmp/ned). Writes /tmp/promo.json (signals per word).
import re, collections, json, gzip, base64, sys
from wordfreq import zipf_frequency
def norm(w): return re.sub(r'[^a-z]','',w.lower())
cn={}; cur=50
for l in open('/home/claude/web/wordlist30.txt'):
    l=l.strip()
    if not l: continue
    if l[0]=='#': cur=int(l[1:]); continue
    cn[norm(l)]=cur
def load(fn):
    d={}
    for l in open(fn,encoding='utf-8',errors='ignore'):
        p=l.rstrip('\n').split(';')
        if len(p)<2: continue
        try: s=int(p[1])
        except: continue
        w=norm(p[0])
        if w: d[w]=max(d.get(w,-1),s)
    return d
stwl=load('/mnt/user-data/uploads/c2d6ebd5-spreadthewordlist.txt')
kug=load('/tmp/kug/jkugelman-wordlist.txt')
ned=load('/tmp/ned/nediger list.txt')
js=open('/home/claude/web/js/english.js').read(); b=re.search(r'"([A-Za-z0-9+/=]+)"',js).group(1)
EN=set(gzip.decompress(base64.b64decode(b)).decode().split('\n'))
fifty=[w for w,s in cn.items() if s==50 and 3<=len(w)<=15]
print('CN words scored exactly 50, 3-15 letters:',len(fifty))
rows=collections.defaultdict(collections.Counter)
promo={}
for w in fifty:
    L=len(w); b='3' if L==3 else '4' if L==4 else '5' if L==5 else '6' if L==6 else '7' if L==7 else '8+'
    z=zipf_frequency(w,'en')
    sig={'stwl55':stwl.get(w,-1)>=55,'kug60':kug.get(w,-1)>=60,'ned99':ned.get(w,-1)==99,'enable':w in EN,'freq3':z>=3.0,'freq25':z>=2.5}
    sig['two_lists']=sum([sig['stwl55'],sig['kug60'],sig['ned99']])>=2
    sig['list_and_freq']=(sig['stwl55'] or sig['kug60'] or sig['ned99']) and z>=2.5
    rows[b]['total']+=1
    for k,v in sig.items():
        if v: rows[b][k]+=1
    promo[w]=(sig,round(z,2))
keys=['total','stwl55','kug60','ned99','two_lists','enable','freq3','freq25','list_and_freq']
print('len  '+' '.join(k.rjust(13) for k in keys))
for b in ['3','4','5','6','7','8+']:
    print(b.ljust(4),' '.join(str(rows[b][k]).rjust(13) for k in keys))
json.dump({w:[v[0],v[1]] for w,v in promo.items()},open('/tmp/promo.json','w'))
# the rule used by the app (2026-12-23): two of the other lists rate it top tier, or one does and it is reasonably common (zipf >= 2.5)
sel = sorted(w for w, (sig, z) in promo.items() if sig['two_lists'] or sig['list_and_freq'])
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/promoted.txt'
open(out, 'w').write('\n'.join(sel) + '\n'); print('promoted', len(sel), '->', out)
