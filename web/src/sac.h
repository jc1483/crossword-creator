// Singleton arc consistency on open squares (idea 6 of the improvement plan, 2026-12-23).
// For each undetermined square (fewest letters first) and each letter still possible there: assume it, propagate, undo. A letter whose
// assumption wipes out a slot can never be part of a fill, so it is removed for good (at the caller's trail level) and propagated.
// Repeats until nothing changes. Sound: never removes a letter some fill uses, so "unsat" is a proof.
// maxlet > 0: only probe squares with at most maxlet letters (cheaper, weaker). Returns 0 = proven unfillable, 1 = fixpoint, -1 = time up.
static int sac_last=2;   // result of the last SAC run inside solve(): 0 unsat, 1 fixpoint, -1 time up, 2 not run
static int sac_run(double secs, int maxlet, long *probes, int *removed){
 clock_t t0s=clock(); *probes=0; *removed=0; int changed=1;
 while(changed){ changed=0;
  static int cr[MAXN*MAXN], cc[MAXN*MAXN], ck[MAXN*MAXN]; int nc=0;
  for(int r=0;r<N;r++)for(int c=0;c<N;c++){ if(grid[r][c]=='#'||wild[r][c]) continue; int m=cellmask(r,c); if(!m) return 0;
    int k=__builtin_popcount(m); if(k<2||(maxlet>0&&k>maxlet)) continue; cr[nc]=r; cc[nc]=c; ck[nc]=k; nc++; }
  for(int i=1;i<nc;i++){ int r=cr[i],c=cc[i],k=ck[i],j=i-1; while(j>=0&&ck[j]>k){ cr[j+1]=cr[j]; cc[j+1]=cc[j]; ck[j+1]=ck[j]; j--; } cr[j+1]=r; cc[j+1]=c; ck[j+1]=k; }
  for(int i=0;i<nc;i++){ int r=cr[i],c=cc[i]; int m=cellmask(r,c); if(!m) return 0; if(!(m&(m-1))) continue;
    for(int l=0;l<26;l++){ if(!(m>>l&1)) continue;
      if(((double)(clock()-t0s))/CLOCKS_PER_SEC>secs) return -1;
      (*probes)++; int mark=ntr; level++; int q[2],nq=0,ok=1;
      for(int d=0;d<2&&ok;d++){ int s=slotAt[r][c][d]; if(s<0) continue; int rr=restrict_(s,posAt[r][c][d],1<<l); if(rr<0) ok=0; else if(rr>0) q[nq++]=s; }
      if(ok) ok=propagate(q,nq);
      undo_to(mark); level++;
      if(!ok){ // remove l from this square for good
        m&=~(1<<l); (*removed)++; changed=1; int q2[2],n2=0;
        for(int d=0;d<2;d++){ int s=slotAt[r][c][d]; if(s<0) continue; int rr=restrict_(s,posAt[r][c][d],m); if(rr<0) return 0; if(rr>0) q2[n2++]=s; }
        if(!propagate(q2,n2)) return 0;
        m=cellmask(r,c); if(!m) return 0; } } } }
 return 1; }
