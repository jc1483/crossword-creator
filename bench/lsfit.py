import json,itertools,math
r=json.load(open('lsdata2.json'))
def rank(v):
    o=sorted(range(len(v)),key=lambda i:v[i]); rk=[0]*len(v); i=0
    while i<len(o):
        j=i
        while j+1<len(o) and v[o[j+1]]==v[o[i]]: j+=1
        for k in range(i,j+1): rk[o[k]]=(i+j)/2
        i=j+1
    return rk
def sp(a,b):
    ra,rb=rank(a),rank(b); n=len(a); ma=sum(ra)/n; mb=sum(rb)/n
    num=sum((x-ma)*(y-mb) for x,y in zip(ra,rb)); da=sum((x-ma)**2 for x in ra)**.5; db=sum((y-mb)**2 for y in rb)**.5
    return num/(da*db) if da and db else 0
def auc(x,y):
    pos=[a for a,b in zip(x,y) if b]; neg=[a for a,b in zip(x,y) if not b]
    return sum((p>n)+0.5*(p==n) for p in pos for n in neg)/(len(pos)*len(neg))
mx=max(x['wipe']+5*x['dead'] for x in r if x['start'])
for x in r: x['u']=-(x['wipe']+5*x['dead']) if x['start'] else -(mx+10)
def solve(A,b):  # gaussian elimination
    n=len(A); M=[A[i][:]+[b[i]] for i in range(n)]
    for i in range(n):
        p=max(range(i,n),key=lambda k:abs(M[k][i])); M[i],M[p]=M[p],M[i]
        for k in range(n):
            if k!=i:
                f=M[k][i]/M[i][i]
                for j in range(i,n+1): M[k][j]-=f*M[i][j]
    return [M[i][n]/M[i][i] for i in range(n)]
def fit(tr,F,lam=3.0):
    mu={f:sum(x[f] for x in tr)/len(tr) for f in F}; sd={f:(sum((x[f]-mu[f])**2 for x in tr)/len(tr))**.5 or 1 for f in F}
    Z=[[(x[f]-mu[f])/sd[f] for f in F] for x in tr]; y=[x['u'] for x in tr]; ym=sum(y)/len(y)
    A=[[sum(z[i]*z[j] for z in Z)+(lam if i==j else 0) for j in range(len(F))] for i in range(len(F))]
    b=[sum(z[i]*(yy-ym) for z,yy in zip(Z,y)) for i in range(len(F))]
    w=solve(A,b); return lambda x: sum(wi*(x[f]-mu[f])/sd[f] for wi,f in zip(w,F)), w, mu, sd
fams=sorted(set(x['fam'] for x in r))
def lofo(F):
    pred={}
    for fa in fams:
        tr=[x for x in r if x['fam']!=fa]; te=[x for x in r if x['fam']==fa]
        g,*_=fit(tr,F)
        for x in te: pred[x['path']]=g(x)
    p=[pred[x['path']] for x in r]
    S=[i for i,x in enumerate(r) if x['start']]
    return sp(p,[x['u'] for x in r]), auc(p,[x['start'] for x in r]), sp([p[i] for i in S],[r[i]['u'] for i in S])
print('old score   ', 'spearman(u) %.2f AUC(start) %.2f spearman(u|start) %.2f'%(sp([x['oldscore'] for x in r],[x['u'] for x in r]),auc([x['oldscore'] for x in r],[x['start'] for x in r]),sp([x['oldscore'] for x in r if x['start']],[x['u'] for x in r if x['start']])))
cand=['letters','edge_need','need','openbox','long9','cross_p10','cross_mean','weak_letters','crowd','sandwich','xings','meanlen']
res=[]
for k in (1,2,3,4):
    for F in itertools.combinations(cand,k): res.append((lofo(F),F))
res.sort(key=lambda t:-(t[0][0]))
for (a,b,c),F in res[:12]: print('LOFO spearman(u) %.2f AUC(start) %.2f spearman(u|start) %.2f'%(a,b,c),F)
json.dump([list(F) for _,F in res[:5]],open('lsfit_top.json','w'))
