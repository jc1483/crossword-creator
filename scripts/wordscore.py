import math, collections, sys
words=[w for w in open('xw6.txt').read().split() if 3<=len(w)<=8]
support=collections.Counter()
for w in words:
    for ch in set(w): support[ch]+=1
mx=max(support.values())
def letter_score(ch): return math.log(support[ch]+1)/math.log(mx+1)
def word_score(w):
    """Fillability of a theme word under every-letter-crossed rules.
    1.0 = every letter is as crossable as the friendliest letter. Penalizes rare letters
    and length (long entries constrain more of the grid)."""
    ls=[letter_score(ch) for ch in w]
    base=sum(ls)/len(ls)
    weakest=min(ls)
    rare=sum(1 for ch in w if ch in 'jqxzvkw')
    length_pen=max(0,len(w)-9)*0.01
    return round(0.7*base+0.3*weakest-0.03*rare-length_pen,3)
if __name__=='__main__':
    print('letter crossability (0-1):',' '.join(f'{ch}{letter_score(ch):.2f}' for ch,_ in support.most_common()))
    for line in open(sys.argv[1]):
        g=line.split(); kind,ws=g[0],g[1:]
        ranked=sorted(ws,key=lambda w:-word_score(w))
        print(kind,'|',ws[0],'->',', '.join(f'{w}:{word_score(w)}' for w in ranked))
