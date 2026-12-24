#include "aclib.h"
#include "bpest.h"
#ifndef ACPEN
#define ACPEN 30.0
#endif
#ifndef WP
#define WP 15.0
#endif
#ifndef SW
#define SW 10.0
#endif
#ifndef WT
#define WT 140
#endif
#ifndef DW
#define DW 60.0
#endif
#ifndef INITB
#define INITB 25
#endif
#include <math.h>

// early rejection: when ac_limit is set, propagation stops (ac_aborted=1) as soon as more than ac_limit slots are wiped out
int ac_limit=1<<30, ac_aborted=0; char ac_long[MAXS];   // long slots count once whether wiped or not, so only other wipes count toward the limit
int ac_deadcount(){ // full propagation that continues past wipeouts; returns #slots with empty domain
 int q[MAXS]; for(int s=0;s<ns;s++){ q[s]=s; inq[s]=1; }
 int dead[MAXS]={0}; int nd=0, nl=0; for(int s=0;s<ns;s++) if(!cnt[s]){dead[s]=1; if(sdrop[s]) continue; nd++; nl+=!ac_long[s];}
 if(nl>ac_limit){ for(int s=0;s<ns;s++) inq[s]=0; ac_aborted=1; return nd; }
 while(1){ int best=-1; for(int s=0;s<ns;s++) if(inq[s]&&!dead[s]&&(best<0||cnt[s]<cnt[best])) best=s; if(best<0) break; inq[best]=0;
  int s=best; for(int i=0;i<sl[s].L;i++){ int t=sl[s].xs[i]; if(t<0||dead[t]) continue; int m=letmask(s,i); int r=restrict_(t,sl[s].xp[i],m); if(r<0){ dead[t]=1; nd++; nl+=!ac_long[t]; if(nl>ac_limit){ for(int u=0;u<ns;u++) inq[u]=0; ac_aborted=1; return nd; } } else if(r>0) inq[t]=1; } }
 for(int s=0;s<ns;s++) inq[s]=0;
 return nd+strict_excess(dead)+long_excess(); }   // strict_excess replaces budget_excess (it counts forced-weak slots too)
// fill runs longer than LONGMAX (a run with at least one non-theme square): a hard rule since 2026-12-23. As a soft +1 failing slot
// the search traded them for other slots (user grid: 14- and 20-letter fill runs on a layout that can keep every run at 9).
// A move may not raise the count; a start that already has some (pasted grid, old session) keeps them until a move removes one.
int longruns(void);
long acoks=0; char bestblk[MAXN][MAXN]; int TBF; char fixedc[MAXN][MAXN]; char capm[MAXN][MAXN]; char blk[MAXN][MAXN];
int fr[MAXN*MAXN][2], nf;
int structural(){ int bad=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!blk[r][c]) for(int d=0;d<2;d++){
   int dr=d,dc=1-d,a=0,b=0,rr=r-dr,cc=c-dc; while(rr>=0&&cc>=0&&!blk[rr][cc]){a++;rr-=dr;cc-=dc;} rr=r+dr;cc=c+dc; while(rr<N&&cc<N&&!blk[rr][cc]){b++;rr+=dr;cc+=dc;}
   int L=a+b+1; if(L<3) bad+=(L==1?2:1); }
 return bad; }
int longruns(void){ if(!LONGMAX) return 0; int n=0;
 for(int d=0;d<2;d++) for(int a=0;a<N;a++){ int b=0; while(b<N){ int r=d?b:a, c=d?a:b; if(blk[r][c]){ b++; continue; }
   int s=b, open=0; while(b<N){ int rr=d?b:a, cc=d?a:b; if(blk[rr][cc]) break; if(!fixedc[rr][cc]) open=1; b++; } if(open&&b-s>LONGMAX) n++; } }
 return n; }
int connected(){ static int seen[MAXN][MAXN]; memset(seen,0,sizeof seen); int q[MAXN*MAXN][2],h=0,t=0,tot=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!blk[r][c]){tot++; if(!t){q[t][0]=r;q[t][1]=c;t++;seen[r][c]=1;}}
 while(h<t){int r=q[h][0],c=q[h][1];h++; int dd[4][2]={{0,1},{1,0},{0,-1},{-1,0}}; for(int k=0;k<4;k++){int a=r+dd[k][0],b=c+dd[k][1]; if(a>=0&&b>=0&&a<N&&b<N&&!blk[a][b]&&!seen[a][b]){seen[a][b]=1;q[t][0]=a;q[t][1]=b;t++;}}}
 return t==tot; }

#define HS (1<<20)
char *hk[HS]; int *hm[HS]; int hcount=0;
void hclear(){ for(int i=0;i<HS;i++) if(hk[i]){free(hk[i]); free(hm[i]); hk[i]=0;} hcount=0; }
unsigned long hsh(const char*s){unsigned long h=1469598103934665603UL; while(*s){h^=(unsigned char)*s++; h*=1099511628211UL;} return h;}
uint64_t tb[4096];
int *patmask(const char*p){ if(hcount>HS/2) hclear(); unsigned long h=hsh(p)&(HS-1); while(hk[h]){ if(!strcmp(hk[h],p)) return hm[h]; h=(h+1)&(HS-1);} int L=strlen(p),nb=nbk[L];
 int *m=calloc(L+1,sizeof(int));
 if(L>MAXL||!lwn[L]){ hk[h]=strdup(p); hm[h]=m; return m; }
 for(int k=0;k<nb;k++) tb[k]=~0ULL; if(lwn[L]%64) tb[nb-1]=(1ULL<<(lwn[L]%64))-1;
 for(int i=0;i<L;i++) if(p[i]!='?') for(int k=0;k<nb;k++) tb[k]&=bits[L][i][p[i]-'a'][k];
 for(int i=0;i<L;i++) for(int l=0;l<26;l++){ uint64_t*b=bits[L][i][l]; for(int k=0;k<nb;k++) if(tb[k]&b[k]){m[i]|=1<<l;break;} }
 hk[h]=strdup(p); hm[h]=m; hcount++; return m; }
int cm[MAXN][MAXN][2];
int deadcells(){ int dead=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++){cm[r][c][0]=cm[r][c][1]=0x3ffffff;}
 for(int d=0;d<2;d++)for(int a=0;a<N;a++){int b=0; while(b<N){int r=d?b:a,c=d?a:b; if(blk[r][c]){b++;continue;} int s0=b; char p[MAXN+1]; int n=0; while(b<N&&!blk[d?b:a][d?a:b]){char ch=fixedc[d?b:a][d?a:b]; p[n++]=ch?ch:'?'; b++;} p[n]=0; if(n<2) continue;
   int *m=patmask(p); if(!m[0]) dead+=3; for(int i=0;i<n;i++){int rr=d?s0+i:a,cc=d?a:s0+i; cm[rr][cc][d]=m[i];} }}
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!blk[r][c]&&!fixedc[r][c]&&!(cm[r][c][0]&cm[r][c][1])) dead++;
 return dead; }
int nwords(){ int n=0; for(int d=0;d<2;d++)for(int a=0;a<N;a++){int b=0; while(b<N){int r=d?b:a,c=d?a:b; if(blk[r][c]){b++;continue;} int s0=b; while(b<N&&!blk[d?b:a][d?a:b]) b++; if(b-s0>=2) n++;}} return n; }
double lastls; int lastac;
double cost(){ int st=structural(); double c=st*10.0; if(!connected()) c+=40; lastac=0;
 if(st==0){ int dc=deadcells(); if(dc){ c+=dc*5.0; return c; } for(int r=0;r<N;r++)for(int cc=0;cc<N;cc++) grid[r][cc]=blk[r][cc]?'#':(fixedc[r][cc]?fixedc[r][cc]:'.');
   if(!setup_grid()) c+=30; else { double ls; int ok=root_ac(&ls); lastls=ls; if(!ok) c+=30; else { lastac=1; c-=ls*0.002; } } }
 return c; }
#include <signal.h>
#include <unistd.h>
#include <time.h>
static double now_s(){ struct timespec ts; clock_gettime(CLOCK_MONOTONIC,&ts); return ts.tv_sec+ts.tv_nsec*1e-9; }
void dumpbest(){
 memcpy(blk,bestblk,sizeof blk); printf("BESTSTATE struct %d conn %d words %d\n",structural(),connected(),nwords());
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!blk[r][c]) for(int d=0;d<2;d++){ int dr=d,dc=1-d,a=0,b=0,rr=r-dr,cc=c-dc; while(rr>=0&&cc>=0&&!blk[rr][cc]){a++;rr-=dr;cc-=dc;} rr=r+dr;cc=c+dc; while(rr<N&&cc<N&&!blk[rr][cc]){b++;rr+=dr;cc+=dc;} if(a+b+1<3) printf("VIOL %d %d %c len %d fixed %c\n",r,c,"AD"[d],a+b+1,fixedc[r][c]?fixedc[r][c]:'-'); }
 for(int r=0;r<N;r++){for(int c=0;c<N;c++) printf("%c ",blk[r][c]?'.':(fixedc[r][c]?fixedc[r][c]-32:'_')); printf("\n");}

 fflush(stdout); }
void onterm(int sig){ dumpbest(); _exit(0); }
static double fl_slack=0;
// fill results for clean patterns (0 dead, 0 failing): 1 solved, 2 proven unfillable, 3 timed out. A clean pattern that cannot be
// filled is penalised like UNSATP failing slots so the search moves on instead of sitting on it (two user patterns were 0/0 but unfillable).
#define MH (1<<16)
static uint64_t mk[MH]; static unsigned char mv[MH]; static long n_unsat=0,n_tout=0,n_solved=0;
static uint64_t blkhash(){ uint64_t h=1469598103934665603ULL; for(int k=0;k<nf;k++){ h^=(uint64_t)blk[fr[k][0]][fr[k][1]]+1+k*3ULL; h*=1099511628211ULL; } return h|1; }
static int memo_get(uint64_t h){ unsigned i=(unsigned)(h&(MH-1)); while(mk[i]){ if(mk[i]==h) return mv[i]; i=(i+1)&(MH-1);} return 0; }
static void memo_put(uint64_t h,int v){ static int used=0; if(used>MH/2){ memset(mk,0,sizeof mk); used=0; } unsigned i=(unsigned)(h&(MH-1)); while(mk[i]&&mk[i]!=h) i=(i+1)&(MH-1); if(!mk[i]) used++; mk[i]=h; mv[i]=(unsigned char)v; }
static double envd(const char*k,double d){ const char*v=getenv(k); return v?atof(v):d; }
static double slack_now(double w){ double sl_=0; for(int s=0;s<ns;s++) sl_+=log10(1.0+cnt[s]); return sl_*w; }
// flip mode also prefers patterns within the soft black-square target (TBSOFT, XBW: see main); fl_nbl = free blacks of the last st_eval
static int g_TBS=1<<30; static double g_XBW=4.0; static int fl_nbl=0;
#define EVALF(dd,ww) ((dd)*DW + ((dd)?99:(ww))*WP - ((dd)?0:fl_slack) + (fl_nbl>g_TBS?(fl_nbl-g_TBS)*g_XBW:0))

// ---------------- FLIP mode: steepest-descent black-square flipping around the failing slots ----------------
static double wall_end_g=0;
static int focus[MAXN][MAXN];
static double fl_solsec=10; static int fl_bestL=0; static int fl_lr0=1<<30;   // long fill runs of the flip start (may not rise)
static int st_eval(int*dd,int*ww){ // full evaluation of blk; returns 1 if valid; sets dead/wipe; tries to solve if AC passes
 int nbl=0; for(int k=0;k<nf;k++) nbl+=blk[fr[k][0]][fr[k][1]]; fl_nbl=nbl;
 if(nbl>TBF||structural()||!connected()||longruns()>fl_lr0) return 0;
 int d=deadcells(); *dd=d; *ww=99; fl_slack=0; if(d) return 1;
 for(int rr=0;rr<N;rr++)for(int cc=0;cc<N;cc++) grid[rr][cc]=blk[rr][cc]?'#':(fixedc[rr][cc]?fixedc[rr][cc]:'.');
 if(!setup_grid()) return 1;
 int w=ac_deadcount(); *ww=w;
 { double sl_=0; for(int s=0;s<ns;s++) sl_+=log10(1.0+cnt[s]); fl_slack=sl_*(getenv("FLIPSLACK")?atof(getenv("FLIPSLACK")):0.02); }
 if(w==0){ setup_grid(); double ls; if(root_ac(&ls)){ int L=0; for(int rr=0;rr<N;rr++)for(int cc=0;cc<N;cc++) L+=!blk[rr][cc];
    uint64_t hh=blkhash(); int res, mm=memo_get(hh); if(mm) res=(mm==1?1:mm==2?0:-1); else { res=solve(fl_solsec); memo_put(hh,res==1?1:res==0?2:3); }
    fprintf(stderr,"flip: AC ok -> %s\n",res==1?"SOLVED":res<0?"timeout":"unsat"); if(res==0){ *ww=1; n_unsat++; } else if(res<0) n_tout++;
    if(res==1&&L>fl_bestL){ fl_bestL=L; printf("SOLVED letters %d/%d (%.1f%%)\n",L,N*N,100.0*L/(N*N)); print_solution(stdout); fflush(stdout); } } else *ww=1; }
 return 1; }
static void set_focus(int R){ // cells within R of a wiped-out slot (needs ac_deadcount state from the last st_eval)
 memset(focus,0,sizeof focus);
 for(int s=0;s<ns;s++) if(cnt[s]==0) for(int i=0;i<sl[s].L;i++){ int r=sl[s].r+(sl[s].d?i:0), c=sl[s].c+(sl[s].d?0:i);
   for(int a=r-R;a<=r+R;a++)for(int b=c-R;b<=c+R;b++) if(a>=0&&b>=0&&a<N&&b<N&&!fixedc[a][b]&&!capm[a][b]) focus[a][b]=1; } }
static void flipmode(int R){
 int d,w; if(!st_eval(&d,&w)){ fprintf(stderr,"flip: start invalid\n"); return; }
 double cur=EVALF(d,w); memcpy(bestblk,blk,sizeof blk); double best=cur; set_focus(R);
 fprintf(stderr,"flip start: dead %d wipeouts %d\n",d,w);
 int tabu[64][2]={{0}}; int nt=0; int side=0; long evals=0;
 while(!(wall_end_g>0&&now_s()>wall_end_g) && fl_bestL==0){
  int cand[MAXN*MAXN][2],nc=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(focus[r][c]){cand[nc][0]=r;cand[nc][1]=c;nc++;}
  if(!nc) break;
  double bc=1e18; int bm[2][2],bn=0;
  // singles
  for(int i=0;i<nc;i++){ int r=cand[i][0],c=cand[i][1]; int isT=0; for(int t=0;t<nt;t++) if(tabu[t][0]==r&&tabu[t][1]==c) isT=1;
    blk[r][c]^=1; int dd,ww; if(st_eval(&dd,&ww)){ evals++; double v=EVALF(dd,ww); if(v<bc&&(!isT||v<best)){bc=v;bn=1;bm[0][0]=r;bm[0][1]=c;} } blk[r][c]^=1;
    if(fl_bestL||(wall_end_g>0&&now_s()>wall_end_g)) break; }
  // pairs of nearby cells (needed to keep every run 3+ letters when one flip alone breaks structure)
  if(bc>=cur) for(int i=0;i<nc&&!fl_bestL;i++) for(int j=i+1;j<nc;j++){ int r1=cand[i][0],c1=cand[i][1],r2=cand[j][0],c2=cand[j][1];
    if(abs(r1-r2)+abs(c1-c2)>3) continue;
    blk[r1][c1]^=1; blk[r2][c2]^=1; int dd,ww; if(st_eval(&dd,&ww)){ evals++; double v=EVALF(dd,ww); if(v<bc){bc=v;bn=2;bm[0][0]=r1;bm[0][1]=c1;bm[1][0]=r2;bm[1][1]=c2;} }
    blk[r1][c1]^=1; blk[r2][c2]^=1;
    if(wall_end_g>0&&now_s()>wall_end_g) break; }
  // swaps: flip one cell near the failing slots and the opposite way one free cell anywhere (keeps the black-square count)
  if(bc>=cur){ int tried=0; int maxs=getenv("FLIPSWAPS")?atoi(getenv("FLIPSWAPS")):3000;
   for(int i=0;i<nc&&tried<maxs&&!fl_bestL;i++){ int r1=cand[i][0],c1=cand[i][1];
    for(int k=0;k<nf&&tried<maxs;k++){ int r2=fr[k][0],c2=fr[k][1]; if(blk[r2][c2]==blk[r1][c1]||(r2==r1&&c2==c1)) continue;
      if(rand()%3) continue;                       // sample a third of the pairs per sweep
      blk[r1][c1]^=1; blk[r2][c2]^=1; int dd,ww; tried++;
      if(st_eval(&dd,&ww)){ evals++; double v=EVALF(dd,ww); if(v<bc){bc=v;bn=2;bm[0][0]=r1;bm[0][1]=c1;bm[1][0]=r2;bm[1][1]=c2;} }
      blk[r1][c1]^=1; blk[r2][c2]^=1;
      if(wall_end_g>0&&now_s()>wall_end_g) break; } } }
  if(!bn) break;
  if(bc<cur) side=0; else if(bc==cur&&side<25) side++; else { // stuck: widen the neighbourhood once, then stop
    if(R<4){ R++; set_focus(R); fprintf(stderr,"flip: widening to radius %d\n",R); continue; } break; }
  for(int q=0;q<bn;q++){ blk[bm[q][0]][bm[q][1]]^=1; tabu[nt%64][0]=bm[q][0]; tabu[nt%64][1]=bm[q][1]; nt++; }
  st_eval(&d,&w); cur=EVALF(d,w); set_focus(R);
  if(cur<best){ best=cur; memcpy(bestblk,blk,sizeof blk); fprintf(stderr,"flip: dead %d wipeouts %d (evals %ld)\n",d,w,evals); }
 }
 fprintf(stderr,"flip done: best cost %.1f evals %ld\n",best,evals); }

int main(int argc,char**argv){
 // args: layoutgrid themeentries dict B iters solve_secs seed temp
 signal(SIGTERM,onterm); int seed=atoi(argv[7]); srand(seed); double T0=atof(argv[8]); double solsec=atof(argv[6]); long iters=atol(argv[5]); int B=atoi(argv[4]);
 FILE*f=fopen(argv[1],"r"); char b[64]; N=0; char tok[MAXN*MAXN]; int nt=0; while(fscanf(f,"%63s",b)==1) tok[nt++]=b[0]; fclose(f); N=(int)(sqrt(nt)+0.5);
 for(int r=0;r<N;r++)for(int c=0;c<N;c++){char ch=tok[r*N+c]; fixedc[r][c]=(ch=='.'||ch=='_')?0:(ch>='A'&&ch<='Z'?ch+32:ch);}
 f=fopen(argv[2],"r"); char w[64]; int R,C,D; while(fscanf(f,"%63s %d %d %d",w,&R,&C,&D)==4){ int L=strlen(w),dr=D,dc=1-D; int a=R-dr,bb=C-dc; if(a>=0&&bb>=0) capm[a][bb]=1; a=R+dr*L; bb=C+dc*L; if(a<N&&bb<N) capm[a][bb]=1; } fclose(f);
 load_dict(argv[3]);
 nf=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++){ blk[r][c]=capm[r][c]; if(!capm[r][c]&&!fixedc[r][c]){fr[nf][0]=r;fr[nf][1]=c;nf++;} }
 int caps=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) caps+=capm[r][c];
 fprintf(stderr,"N=%d free=%d caps=%d B=%d\n",N,nf,caps,B);
 // start all free white; moves toggle one free cell, keeping structure valid (all runs >=3, connected)
 double LAMBDA=0; TBF=atoi(argv[4])-caps; fprintf(stderr,"target free blacks %d\n",TBF);
 int nb_=0; for(int k=0;k<nf;k++) blk[fr[k][0]][fr[k][1]]=0;
 int st0=structural(); fprintf(stderr,"all-white structural=%d\n",st0);
 #define FULLCOST(dc,nbl) ((dc)*5.0+(nbl)*LAMBDA)
 for(int k=0;k<nf;k++) blk[fr[k][0]][fr[k][1]]=(rand()%100<INITB);
 if(argc>9){ FILE*sf=fopen(argv[9],"r"); char t[64]; for(int r=0;r<N;r++)for(int c=0;c<N;c++){ if(fscanf(sf,"%63s",t)!=1){fprintf(stderr,"bad start file\n");return 1;} if(!fixedc[r][c]&&!capm[r][c]) blk[r][c]=(t[0]=='#'||t[0]=='.'); } fclose(sf); fprintf(stderr,"started from given pattern\n"); }
 

#define TOT(dc,nbl,st,cn) ((dc)*DW+fabs((nbl)-TBF)*1.0+(st)*SW+((cn)?0:40.0)+(nwords()<WT?(WT-nwords())*0.7:0))
 int nb0=0; for(int k=0;k<nf;k++) nb0+=blk[fr[k][0]][fr[k][1]];
 int dc=deadcells(); double cur=TOT(dc,nb0,structural(),connected()), best=1e18; int bestL=0;
 if(argc<=9){ fprintf(stderr,"patac6 needs a structurally valid start pattern (arg 9)\n"); return 1; }
 { int st0=structural(); if(st0||!connected()){ fprintf(stderr,"start pattern not structurally valid (struct %d)\n",st0); return 1; } }
 double BPW=envd("BPW",0), BPREF=envd("BPREF",100);
 long rejected=0, wipeevals=0; int lastwipe=-1; double SLK=envd("ASLACK",0.02), UNSATP=envd("UNSATP",WP);
 // TBSOFT (env): the target black count; blacks above it (up to the hard budget TB) cost XBW each, so patterns within the target win ties
 int TBS=getenv("TBSOFT")?atoi(getenv("TBSOFT"))-caps:1<<30; double XBW=envd("XBW",4.0);
 #define EVAL(dd,wp,nb) ((dd)*DW + (wp)*WP + ((nb)>TBF?1000.0:0) + ((nb)>TBS?((nb)-TBS)*XBW:0))
 int nbl0=0; for(int k=0;k<nf;k++) nbl0+=blk[fr[k][0]][fr[k][1]];
 int d0=deadcells(); int w0=99; if(!d0){ for(int rr=0;rr<N;rr++)for(int cc=0;cc<N;cc++) grid[rr][cc]=blk[rr][cc]?'#':(fixedc[rr][cc]?fixedc[rr][cc]:'.'); if(setup_grid()) w0=ac_deadcount(); }
 cur=EVAL(d0,d0?99:w0,nbl0); best=1e18;
 fprintf(stderr,"start: dead %d wipeouts %d blacks %d (budget %d)\n",d0,d0?-1:w0,nbl0,TBF);
 double wall_end=getenv("WALL")?now_s()+atof(getenv("WALL")):0; long itdone=0;
 static int frc[MAXN*MAXN]; int nfc=0; if(core_on()){ for(int k=0;k<nf;k++) if(IN_CORE(fr[k][0],fr[k][1])) frc[nfc++]=k; fprintf(stderr,"core window %d,%d-%d,%d: %d free squares move\n",core_r0,core_c0,core_r1,core_c1,nfc); }
 int EARLY=getenv("EARLY")?atoi(getenv("EARLY")):1; double uacc=1; long early0=0, earlyab=0;   // early rejection on by default (EARLY=0 turns it off)
 int curLR=longruns(); if(curLR) fprintf(stderr,"start has %d fill run(s) longer than %d letters\n",curLR,LONGMAX);
 if(getenv("FLIP")){ fl_lr0=curLR; g_TBS=TBS; g_XBW=XBW; wall_end_g=wall_end; fl_solsec=solsec; flipmode(atoi(getenv("FLIP"))); printf("CLEANCHECK solved %ld unsat %ld timeout %ld\n",n_solved,n_unsat,n_tout); dumpbest(); return 0; }
 for(long it=0;it<iters;it++){ itdone=it;
  if(wall_end>0 && (it&63)==0 && now_s()>wall_end) break;
  double T=T0*(1-(double)it/iters)+0.02;
  int i=nfc?frc[rand()%nfc]:rand()%nf; int r=fr[i][0],c=fr[i][1];
  int mr[3],mc[3],nm=0; mr[nm]=r;mc[nm]=c;nm++;
  int extra=rand()%3; for(int e=0;e<extra;e++){ int rr=r+rand()%5-2, cc=c+rand()%5-2; if(rr<0||cc<0||rr>=N||cc>=N) continue; if(fixedc[rr][cc]||capm[rr][cc]) continue; if(nfc&&!IN_CORE(rr,cc)) continue; int dup=0; for(int q=0;q<nm;q++) if(mr[q]==rr&&mc[q]==cc) dup=1; if(!dup){mr[nm]=rr;mc[nm]=cc;nm++;} }
  for(int q=0;q<nm;q++) blk[mr[q]][mc[q]]^=1;
  int nbl=0; for(int k=0;k<nf;k++) nbl+=blk[fr[k][0]][fr[k][1]];
  int nlr=0; if(nbl>TBF||structural()||!connected()||(nlr=longruns())>curLR){ for(int q=0;q<nm;q++) blk[mr[q]][mc[q]]^=1; rejected++; continue; }
  int d2=deadcells(); int wipe=99; int acpass=0; double slk=0; int drawn=0; double bpv=0;   // drawn: uacc was drawn for this move
  if(d2==0){ for(int rr=0;rr<N;rr++)for(int cc=0;cc<N;cc++) grid[rr][cc]=blk[rr][cc]?'#':(fixedc[rr][cc]?fixedc[rr][cc]:'.');
     if(setup_grid()){
       if(EARLY){ // threshold drawn before the evaluation: reject as soon as the cost provably exceeds it
         uacc=(rand()+1.0)/(RAND_MAX+1.0); drawn=1; double thr=cur-T*log(uacc), slk0=slack_now(SLK);   // slack only shrinks during propagation
         int nlong=0; for(int q=0;q<ns;q++){ ac_long[q]=is_long(q); nlong+=ac_long[q]; }
         double lim=floor((thr+slk0)/WP)-nlong; if(lim<0){ early0++; goto reject; } ac_limit=lim>1e6?1<<30:(int)lim; ac_aborted=0; }
       wipe=ac_deadcount(); ac_limit=1<<30; memset(ac_long,0,ns); wipeevals++; if(EARLY&&ac_aborted){ earlyab++; goto reject; }
       slk=slack_now(SLK); if(wipe==0){ setup_grid(); double ls; if(root_ac(&ls)){ acpass=1; if(BPW>0) bpv=bp_estimate(30,0,0); } else wipe=1; } } }
  double nc=EVAL(d2,wipe,nbl)-slk;
  // estimated fill count (env BPW, idea 1): a clean grid estimated below BPREF (log2) fills costs BPW*(BPREF-est)/10, capped at
  // BPW*15 (one failing slot), so the search drifts toward clean grids likelier to fill
  if(acpass&&BPW>0){ double sh=(BPREF-(bpv<BPREF?bpv:BPREF))/10.0; if(sh>15) sh=15; nc+=BPW*sh; }
  if(acpass){ uint64_t hh=blkhash(); int mm=memo_get(hh); int L=0; for(int rr=0;rr<N;rr++)for(int cc=0;cc<N;cc++) L+=!blk[rr][cc];
    if(!mm){ int res=solve(solsec); acoks++; mm=res==1?1:res==0?2:3; memo_put(hh,mm);
      if(mm==1) n_solved++; else if(mm==2) n_unsat++; else n_tout++;
      fprintf(stderr,"it %ld blacks %d letters %d AC ok -> %s nodes %ld\n",it,nbl,L,mm==1?"SOLVED":mm==3?"timeout":"unsat",nodes);
      if(mm==1&&L>bestL){ bestL=L; printf("SOLVED letters %d/%d (%.1f%%)\n",L,N*N,100.0*L/(N*N)); print_solution(stdout); fflush(stdout); }
      // experiments (env CLEANDUMP=file): append every new clean state's grid and its fill result
#ifndef __wasi__   // native experiments only (append mode needs a WASI call the app runtime does not provide)
      if(getenv("CLEANDUMP")){ FILE*cf=fopen(getenv("CLEANDUMP"),"a"); if(cf){ fprintf(cf,"CLEAN %s\n",mm==1?"solved":mm==2?"unsat":"timeout");
        for(int rr=0;rr<N;rr++){ for(int cc=0;cc<N;cc++) fprintf(cf,"%c ",blk[rr][cc]?'#':(fixedc[rr][cc]?fixedc[rr][cc]:'.')); fprintf(cf,"\n"); } fclose(cf); } }
#endif
 }
    if(mm==2) nc+=UNSATP; else if(mm==3) nc+=UNSATP*0.5; }
  if(nc<=cur||exp((cur-nc)/T)>(drawn?uacc:(double)rand()/RAND_MAX)){ cur=nc; lastwipe=wipe; curLR=nlr;
  } else { reject: for(int q=0;q<nm;q++) blk[mr[q]][mc[q]]^=1; }
  if(bestL&&!getenv("NOSTOP")) break;   // NOSTOP (experiments): keep searching after a fill
  if(cur<best){best=cur; memcpy(bestblk,blk,sizeof blk); fprintf(stderr,"it %ld cost %.2f dead %d wipeouts %d blacks %d (rejected %ld)\n",it,cur,d2,wipe==99?-1:wipe,nbl,rejected);}
 }
 fprintf(stderr,"ITERS %ld\n",itdone); fprintf(stderr,"EVALS %ld early-skip %ld early-abort %ld\n",wipeevals,early0,earlyab); printf("CLEANCHECK solved %ld unsat %ld timeout %ld\n",n_solved,n_unsat,n_tout);
 dumpbest();
 return 0; }
