import sys,os,random
random.seed(5); K=int(sys.argv[1]); out=[]
for L in sorted(os.listdir('.')):
    if not L.startswith('L') or not os.path.exists(L+'/clean.txt'): continue
    recs=[]; cur=None
    for line in open(L+'/clean.txt'):
        if line.startswith('CLEAN'):
            cur=[line.split()[1],[]]; recs.append(cur)
        elif cur is not None and line.strip(): cur[1].append(line.rstrip('\n'))
    os.makedirs(L+'/cg',exist_ok=True)
    for lab in ['solved','unsat','timeout']:
        rs=[r for r in recs if r[0]==lab]; random.shuffle(rs)
        for i,r in enumerate(rs[:K]):
            fn=f'{L}/cg/{lab}_{i}.txt'; open(fn,'w').write('\n'.join(r[1][:21])+'\n'); out.append(f'{L} {fn}')
open('sacjobs.txt','w').write('\n'.join(out)+'\n'); print(len(out))
