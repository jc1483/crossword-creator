import sys,subprocess,re
# usage: lns.py layoutgrid theme dict A_output_with_BESTSTATE radius TB secs seed
lay,theme,dic,afile,R,TB,secs,seed=sys.argv[1:9]; R=int(R)
txt=open(afile).read().split('\n')
i=[k for k,l in enumerate(txt) if l.startswith('BESTSTATE')][-1]
viol=[tuple(map(int,l.split()[1:3])) for l in txt[i+1:] if l.startswith('VIOL')]
grid=[l.split() for l in txt if re.match(r'^([A-Z_.] ){20}[A-Z_.] ?$',l)][-21:]
N=len(grid)
win=set()
for r,c in viol:
    for a in range(r-R,r+R+1):
        for b in range(c-R,c+R+1):
            if 0<=a<N and 0<=b<N: win.add((a,b))
out=[]
for r in range(N):
    row=[]
    for c in range(N):
        ch=grid[r][c]
        if (r,c) in win and not ch.isalpha(): row.append('?')
        elif ch=='.': row.append('#')
        else: row.append(ch)
    out.append(' '.join(row))
open('lns_state.txt','w').write('\n'.join(out)+'\n')
print('violations',len(viol),'window',len(win))
r=subprocess.run(f'timeout {int(secs)+5} ./runsearch_lns {lay} {theme} {dic} {TB} 20 300000 200 {seed} lns_state.txt',shell=True,capture_output=True,text=True)
print(r.stdout[:3000]); print(r.stderr[-800:])
