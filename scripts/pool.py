import json,glob,hashlib,sys
# collect distinct passing layouts with score>1 from all real-theme jsonl logs
src={'real_S0F.jsonl':'lbench_S0F_0','real_S5F.jsonl':'lbench_S5F_0','real3_S0F.jsonl':'lbench_S0F_0r3','real3_S5F.jsonl':'lbench_S5F_0r3',
     'real4_S7a.jsonl':'lbench_S7a_0','real4_S7b.jsonl':'lbench_S7b_0'}
for f in glob.glob('real[56]_*.jsonl'): src[f]='lbench_'+f[6:-6]+'_0'+'r'+f[4]
seen={}; 
for f,tag in src.items():
    try: lines=open(f).read().split('\n')
    except: continue
    for l in lines:
        if not l.strip(): continue
        for e in json.loads(l)['evaluated']:
            if len(e)>=5 and e[3]=='pass' and e[2]>1:
                p=f'/tmp/lg_{tag}_{e[0]}_{e[1]}'
                try: h=hashlib.md5(''.join(sorted(open(p+'_theme.txt').read().split('\n'))).encode()).hexdigest()
                except: continue
                if h not in seen or seen[h][0]<e[2]: seen[h]=(e[2],p)
for sc,p in sorted(seen.values(),reverse=True): print(sc,p)
