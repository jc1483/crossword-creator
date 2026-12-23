// bpest.h: estimated number of fills (log2) of the current domains, by belief propagation between crossing slots.
// Needs aclib.h (dom, cnt, sl, ns, W, lw). Call after arc consistency. Exact on a tree; Bethe approximation otherwise.
// Improvement plan idea 1 (2026-12-23): on 834 clean grids of one layout (45+), AUC 0.87 for "fills" vs "proven unfillable"
// (independent first-moment estimate e1: 0.82; plain product of domain sizes: 0.51; the failing-slot count is 0 for all).
#ifndef BPEST_H
#define BPEST_H
#include <math.h>
#include <string.h>
static double mu[MAXS][MAXL][26], mnew[MAXS][MAXL][26];
// one pass over slot s: new messages to each of its cells (cavity sums), and log Z_s
static double slot_pass(int s, int damp){
 int L=sl[s].L, nb=sl[s].nb; double nu[MAXL][26];
 for(int i=0;i<L;i++){ int t=sl[s].xs[i]; for(int l=0;l<26;l++) nu[i][l]= t<0?1.0:mu[t][sl[s].xp[i]][l]; }
 double acc[MAXL][26]; memset(acc,0,sizeof acc); double Z=0;
 for(int k=0;k<nb;k++){ uint64_t m=dom[s][k]; while(m){ int b=__builtin_ctzll(m); m&=m-1; const char*w=W[lw[L][k*64+b]];
   double pre[MAXL+1], suf[MAXL+1]; pre[0]=1; for(int i=0;i<L;i++) pre[i+1]=pre[i]*nu[i][w[i]-'a'];
   suf[L]=1; for(int i=L-1;i>=0;i--) suf[i]=suf[i+1]*nu[i][w[i]-'a'];
   Z+=pre[L]; for(int i=0;i<L;i++) acc[i][w[i]-'a']+=pre[i]*suf[i+1]; } }
 for(int i=0;i<L;i++){ double t=0; for(int l=0;l<26;l++) t+=acc[i][l]; for(int l=0;l<26;l++){ double v=t>0?acc[i][l]/t:0; mnew[s][i][l]= damp? 0.5*v+0.5*mu[s][i][l] : v; } }
 return Z; }
static double bethe(void){ double lz=0;
 for(int s=0;s<ns;s++){ int L=sl[s].L, nb=sl[s].nb; double Z=0;
   for(int k=0;k<nb;k++){ uint64_t m=dom[s][k]; while(m){ int b=__builtin_ctzll(m); m&=m-1; const char*w=W[lw[L][k*64+b]]; double p=1;
     for(int i=0;i<L;i++){ int t=sl[s].xs[i]; if(t>=0) p*=mu[t][sl[s].xp[i]][w[i]-'a']; } Z+=p; } }
   if(Z<=0) return -999; lz+=log2(Z); }
 for(int s=0;s<ns;s++) if(sl[s].d==0) for(int i=0;i<sl[s].L;i++){ int t=sl[s].xs[i]; if(t<0) continue; int j=sl[s].xp[i]; double z=0;
   for(int l=0;l<26;l++) z+=mu[s][i][l]*mu[t][j][l]; if(z<=0) return -999; lz-=log2(z); }
 return lz; }
// returns the Bethe estimate after up to `iters` damped rounds; *e1 (optional) = the independent estimate; *its = rounds run
static double bp_estimate(int iters, double *e1, int *its){
 for(int s=0;s<ns;s++){ int L=sl[s].L; for(int i=0;i<L;i++) for(int l=0;l<26;l++) mu[s][i][l]=1.0; }
 for(int s=0;s<ns;s++) slot_pass(s,0); memcpy(mu,mnew,sizeof mu);
 double est=bethe(); if(e1) *e1=est; int it;
 for(it=1;it<=iters;it++){ for(int s=0;s<ns;s++) slot_pass(s,1); double diff=0;
   for(int s=0;s<ns;s++) for(int i=0;i<sl[s].L;i++) for(int l=0;l<26;l++){ double d=fabs(mnew[s][i][l]-mu[s][i][l]); if(d>diff) diff=d; }
   memcpy(mu,mnew,sizeof mu); est=bethe(); if(diff<1e-5) break; }
 if(its) *its=it>iters?iters:it; return est; }
#endif
