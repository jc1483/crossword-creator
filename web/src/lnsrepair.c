// runsearch: constraint-driven pattern search over word RUNS with conflict-directed backjumping.
// State: per cell -1 undecided, 0 white, 1 black. A white cell is satisfied when both its across and
// down runs are determined. Decisions pick, for the most constrained unsatisfied (cell,dir), a run [s,e]
// (len>=3, at least one dictionary word fits the fixed letters, ends black/edge), then propagate.
#include "aclib.h"
#include <math.h>
#ifndef MAXFILL
#define MAXFILL 9
#endif
#define HS (1<<20)
char *hk[HS]; int *hm[HS];
unsigned long hsh(const char*s){unsigned long h=1469598103934665603UL; while(*s){h^=(unsigned char)*s++; h*=1099511628211UL;} return h;}
uint64_t tb[8192];
int *patmask(const char*p){ unsigned long h=hsh(p)&(HS-1); while(hk[h]){ if(!strcmp(hk[h],p)) return hm[h]; h=(h+1)&(HS-1);} int L=strlen(p),nb=nbk[L];
 int *m=calloc(L+1,sizeof(int)); if(L>MAXL||!lwn[L]){ hk[h]=strdup(p); hm[h]=m; return m; }
 for(int k=0;k<nb;k++) tb[k]=~0ULL; if(lwn[L]%64) tb[nb-1]=(1ULL<<(lwn[L]%64))-1;
 for(int i=0;i<L;i++) if(p[i]!='?') for(int k=0;k<nb;k++) tb[k]&=bits[L][i][p[i]-'a'][k];
 for(int i=0;i<L;i++) for(int l=0;l<26;l++){ uint64_t*b=bits[L][i][l]; for(int k=0;k<nb;k++) if(tb[k]&b[k]){m[i]|=1<<l;break;} }
 hk[h]=strdup(p); hm[h]=m; return m; }
char fixedc[MAXN][MAXN], capm[MAXN][MAXN];
signed char st[MAXN][MAXN]; int lvl[MAXN][MAXN];     // state and decision level that set it (0 = fixed)
short rs[MAXN][MAXN][2], re[MAXN][MAXN][2];         // determined run start/end per dir (-1 = none)
int msk[MAXN][MAXN][2];                              // letter mask from determined run
int rlvl[MAXN][MAXN][2];
int TB, nblack, nwhite; long nodes3, nlimit; double fsec; long leaves=0, acok=0, solvedN=0;
// trail
typedef struct{ short r,c,kind,old1,old2; int oldm, oldl; }T; T *trail3; int ntr3, cap3;
void push(T t){ if(ntr3==cap3){cap3=cap3?cap3*2:4096; trail3=realloc(trail3,sizeof(T)*cap3);} trail3[ntr3++]=t; }
void undo3(int mark){ while(ntr3>mark){ T t=trail3[--ntr3]; if(t.kind==2){ if(st[t.r][t.c]==1) nblack--; else if(st[t.r][t.c]==0) nwhite--; st[t.r][t.c]=t.old1; lvl[t.r][t.c]=t.oldl; }
   else { int d=t.kind; rs[t.r][t.c][d]=t.old1; re[t.r][t.c][d]=t.old2; msk[t.r][t.c][d]=t.oldm; rlvl[t.r][t.c][d]=t.oldl; } } }
int setst(int r,int c,int v,int L){ if(st[r][c]==v) return 1; if(st[r][c]!=-1) return 0; if(v==1&&fixedc[r][c]) return 0;
 T t={r,c,2,st[r][c],0,0,lvl[r][c]}; push(t); st[r][c]=v; lvl[r][c]=L; if(v==1) nblack++; else nwhite++; return 1; }
// bitset of levels for conflicts
#define MAXLV 512
typedef struct{ uint64_t b[MAXLV/64]; }CS;
void csclr(CS*a){memset(a,0,sizeof *a);} void csadd(CS*a,int l){ if(l>0&&l<MAXLV) a->b[l/64]|=1ULL<<(l%64);} int cshas(CS*a,int l){ return l>0&&l<MAXLV&&(a->b[l/64]>>(l%64)&1);}
void csor(CS*a,CS*b){ for(int i=0;i<MAXLV/64;i++) a->b[i]|=b->b[i]; } void csdel(CS*a,int l){ if(l>0&&l<MAXLV) a->b[l/64]&=~(1ULL<<(l%64)); }
// cells along line through (r,c) in dir d between hard boundaries (caps/edge) -> add their levels
void conflict_line(CS*cs,int r,int c,int d){ int dr=d,dc=1-d; int rr=r,cc=c; while(rr>=0&&cc>=0&&!capm[rr][cc]){ csadd(cs,lvl[rr][cc]); csadd(cs,rlvl[rr][cc][1-d]); rr-=dr;cc-=dc;} rr=r+dr;cc=c+dc; while(rr<N&&cc<N&&!capm[rr][cc]){ csadd(cs,lvl[rr][cc]); csadd(cs,rlvl[rr][cc][1-d]); rr+=dr;cc+=dc;} }
unsigned char okR[2][MAXN][MAXN][MAXN]; // okR[d][line][s][e]
// a black-budget failure depends on every decision that made a square black: all of them join the conflict set
// (adding fewer lets the search jump back past choices that would have used fewer black squares)
void cs_blacks(CS*cs){ for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(st[r][c]==1) csadd(cs,lvl[r][c]); }
int cellat(int d,int line,int i,int*r,int*c){ if(d==0){*r=line;*c=i;} else {*r=i;*c=line;} return 0; }
// assign run [s,e] on line in dir d at level L. returns 1 ok, 0 conflict (fills cs)
int assign_run(int d,int line,int s,int e,int L,CS*cs){
 int r,c; char p[MAXN+1]; int n=0;
 for(int i=s;i<=e;i++){ cellat(d,line,i,&r,&c); char ch=fixedc[r][c]; p[n++]=ch?ch:'?'; } p[n]=0; int*m=patmask(p); if(!m[0]){ return 0; }
 if(s>0){ cellat(d,line,s-1,&r,&c); if(!setst(r,c,1,L)){ csadd(cs,lvl[r][c]); return 0; } }
 if(e<N-1){ cellat(d,line,e+1,&r,&c); if(!setst(r,c,1,L)){ csadd(cs,lvl[r][c]); return 0; } }
 for(int i=s;i<=e;i++){ cellat(d,line,i,&r,&c);
   if(!setst(r,c,0,L)){ csadd(cs,lvl[r][c]); return 0; }
   if(rs[r][c][d]!=-1){ if(rs[r][c][d]!=s||re[r][c][d]!=e){ csadd(cs,rlvl[r][c][d]); return 0;} continue; }
   T t={r,c,d,rs[r][c][d],re[r][c][d],msk[r][c][d],rlvl[r][c][d]}; push(t); rs[r][c][d]=s; re[r][c][d]=e; msk[r][c][d]=m[i-s]; rlvl[r][c][d]=L;
   if(rs[r][c][1-d]!=-1 && !(msk[r][c][0]&msk[r][c][1])){ csadd(cs,rlvl[r][c][1-d]); return 0; } }
 if(nblack>TB){ cs_blacks(cs); return 0; }
 return 1; }
// enumerate options for (r,c,d)
int options(int r,int c,int d,int*os,int*oe,int maxo){
 int line=d?c:r, pos=d?r:c; int n=0; int lo=pos, hi=pos;
 // extent: cells not black (st!=1) and not cap
 while(lo-1>=0){ int rr,cc; cellat(d,line,lo-1,&rr,&cc); if(st[rr][cc]==1) break; lo--; }
 while(hi+1<N){ int rr,cc; cellat(d,line,hi+1,&rr,&cc); if(st[rr][cc]==1) break; hi++; }
 for(int s=lo;s<=pos;s++){ // s-1 must be blackable
   if(s>0){ int rr,cc; cellat(d,line,s-1,&rr,&cc); if(st[rr][cc]==0||fixedc[rr][cc]) continue; }
   for(int e=(pos>s+2?pos:s+2); e<=hi; e++){
     if(e<N-1){ int rr,cc; cellat(d,line,e+1,&rr,&cc); if(st[rr][cc]==0||fixedc[rr][cc]) continue; }
     if(!okR[d][line][s][e]) continue;
     // no conflicting determined runs inside
     int bad=0; for(int i=s;i<=e&&!bad;i++){ int rr,cc; cellat(d,line,i,&rr,&cc); if(rs[rr][cc][d]!=-1&&(rs[rr][cc][d]!=s||re[rr][cc][d]!=e)) bad=1; }
     if(bad) continue;
     if(n<maxo){os[n]=s;oe[n]=e;} n++; } }
 return n; }
int connected(){ static int seen[MAXN][MAXN]; memset(seen,0,sizeof seen); int q[MAXN*MAXN][2],h=0,t=0,tot=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(st[r][c]==0){tot++; if(!t){q[t][0]=r;q[t][1]=c;t++;seen[r][c]=1;}}
 while(h<t){int r=q[h][0],c=q[h][1];h++; int dd[4][2]={{0,1},{1,0},{0,-1},{-1,0}}; for(int k=0;k<4;k++){int a=r+dd[k][0],b=c+dd[k][1]; if(a>=0&&b>=0&&a<N&&b<N&&st[a][b]==0&&!seen[a][b]){seen[a][b]=1;q[t][0]=a;q[t][1]=b;t++;}}}
 return t==tot; }
int ac_deadcount(){ // full propagation that continues past wipeouts; returns #slots with empty domain
 int q[MAXS]; for(int s=0;s<ns;s++){ q[s]=s; inq[s]=1; }
 int dead[MAXS]={0}; int nd=0; for(int s=0;s<ns;s++) if(!cnt[s]){dead[s]=1;nd++;}
 while(1){ int best=-1; for(int s=0;s<ns;s++) if(inq[s]&&!dead[s]&&(best<0||cnt[s]<cnt[best])) best=s; if(best<0) break; inq[best]=0;
  int s=best; for(int i=0;i<sl[s].L;i++){ int t=sl[s].xs[i]; if(t<0||dead[t]) continue; int m=letmask(s,i); int r=restrict_(t,sl[s].xp[i],m); if(r<0){ dead[t]=1; nd++; } else if(r>0) inq[t]=1; } }
 for(int s=0;s<ns;s++) inq[s]=0;
 return nd+strict_excess(dead)+long_excess(); }   // strict_excess replaces budget_excess (it counts forced-weak slots too)
int bestwipe=1000;
// soft black-square target (env TBSOFT = target total blacks, below the hard budget TB): each black above it costs XBW against
// WP per failing slot (as in patac6), so among patterns with the same failing slots the one within the target wins.
// BESTXB = extra blacks of the pattern to beat (its cost is bestwipe*WP + BESTXB*XBW).
int TBSOFT=1<<30; double XBW=4.0, WPC=15.0, bestcost=1e18;
static int anyleaf=0, nobj=0;   // test hooks (env LNS_ANYLEAF, LNS_NOBJ), see tests/c/c_tests.py
int leaf(){ leaves++;
 if(!connected()) return 0;
 if(anyleaf){ printf("FOUND nblack %d\n",nblack); for(int r=0;r<N;r++){for(int c=0;c<N;c++) printf("%c ",st[r][c]==1?'#':'_'); printf("\n");} return 1; }
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) grid[r][c]=(st[r][c]!=0)?'#':(fixedc[r][c]?fixedc[r][c]:'.');
 if(!setup_grid()) return 0; int w=ac_deadcount();
 double cost=w*WPC+(nblack>TBSOFT?(nblack-TBSOFT)*XBW:0);
 if(cost<bestcost){ bestcost=cost; bestwipe=w; printf("IMPROVED %d white %d\n",w,nwhite); for(int r=0;r<N;r++){for(int c=0;c<N;c++) printf("%c ",st[r][c]!=0?'#':(fixedc[r][c]?fixedc[r][c]-32:'_')); printf("\n");} fflush(stdout); }
 if(w) return 0;
 setup_grid(); double ls; if(!root_ac(&ls)) return 0; acok++;
 int res=solve(fsec); int L=nwhite;
 fprintf(stderr,"leaf %ld acok %ld -> %s\n",leaves,acok,res==1?"SOLVED":res==-1?"timeout":"unsat");
 if(res==1){ printf("SOLVED letters %d/%d (%.1f%%)\n",L,N*N,100.0*L/(N*N)); print_solution(stdout); fflush(stdout); return 1; }
 return 0; }
// search: returns 1 solved, 0 fail with conflict set in *cs, -1 limit
int search3(int L,CS*cs){
 if(++nodes3>nlimit) return -1;
 // find most constrained unsatisfied (cell,dir)
 int br=-1,bc=-1,bd=-1,bn=1<<30; static int os[MAXLV][512],oe[MAXLV][512];
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(st[r][c]==0) for(int d=0;d<2;d++) if(rs[r][c][d]==-1){
   int n=options(r,c,d,os[L<MAXLV?L:MAXLV-1],oe[L<MAXLV?L:MAXLV-1],512);
   if(n==0){ csclr(cs); csadd(cs,lvl[r][c]); conflict_line(cs,r,c,d); return 0; }
   if(n<bn){bn=n;br=r;bc=c;bd=d;} }
 if(br<0){ // all whites satisfied: rest become black if budget allows
   int und=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(st[r][c]==-1) und++;
   if(nblack+und<=TB){ int mark=ntr3; for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(st[r][c]==-1) setst(r,c,1,L); int res=leaf(); undo3(mark); csclr(cs); for(int l=1;l<L;l++) csadd(cs,l); return res; }
   // too many blacks: open an undecided cell adjacent to white (or any)
   int cand[MAXN*MAXN][2],nc=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(st[r][c]==-1){ cand[nc][0]=r;cand[nc][1]=c;nc++; }
   int k=rand()%nc; int r=cand[k][0],c=cand[k][1];
   CS my; csclr(&my); int mark=ntr3;
   if(setst(r,c,0,L)){ CS ch; int res=search3(L+1,&ch); if(res!=0) return res; undo3(mark); if(!nobj&&!cshas(&ch,L)){ *cs=ch; return 0; } csor(&my,&ch); }
   undo3(mark);
   if(setst(r,c,1,L)&&nblack>TB) cs_blacks(&my);
   else if(nblack<=TB&&st[r][c]==1){ CS ch; int res=search3(L+1,&ch); if(res!=0) return res; undo3(mark); if(!nobj&&!cshas(&ch,L)){ *cs=ch; return 0; } csor(&my,&ch); }
   undo3(mark); csdel(&my,L); *cs=my; return 0; }
 int n=options(br,bc,bd,os[L],oe[L],512); if(n>512) n=512;
 int ord[512]; for(int i=0;i<n;i++) ord[i]=i; for(int i=n-1;i>0;i--){int j=rand()%(i+1);int t=ord[i];ord[i]=ord[j];ord[j]=t;}
 // prefer longer runs slightly (more white)
 for(int i=0;i<n;i++)for(int j=i+1;j<n;j++){ int li=oe[L][ord[i]]-os[L][ord[i]], lj=oe[L][ord[j]]-os[L][ord[j]]; if(lj>li+PREFLONG){int t=ord[i];ord[i]=ord[j];ord[j]=t;} }
 CS my; csclr(&my); csadd(&my,lvl[br][bc]); conflict_line(&my,br,bc,bd);
 int line=bd?bc:br;
 for(int oi=0;oi<n;oi++){ int s=os[L][ord[oi]], e=oe[L][ord[oi]]; int mark=ntr3; CS loc; csclr(&loc);
   if(assign_run(bd,line,s,e,L,&loc)){ CS ch; int res=search3(L+1,&ch); if(res!=0) return res; undo3(mark);
     if(!nobj&&!cshas(&ch,L)){ *cs=ch; return 0; } csdel(&ch,L); csor(&my,&ch); }
   else { undo3(mark); csor(&my,&loc); } }
 csdel(&my,L); *cs=my; return 0; }
int main(int argc,char**argv){
 // layout theme dict totalBlacks fillsecs nodelimit restarts seed
 anyleaf=!!getenv("LNS_ANYLEAF"); nobj=!!getenv("LNS_NOBJ");
 TB=atoi(argv[4]); fsec=atof(argv[5]); nlimit=atol(argv[6]); int restarts=atoi(argv[7]); srand(atoi(argv[8])); if(argc>10) bestwipe=atoi(argv[10]);
 if(getenv("TBSOFT")) TBSOFT=atoi(getenv("TBSOFT")); if(getenv("XBW")) XBW=atof(getenv("XBW"));
 bestcost=bestwipe*WPC+(getenv("BESTXB")?atoi(getenv("BESTXB")):0)*XBW;
 FILE*f=fopen(argv[1],"r"); char b[64]; char tok[MAXN*MAXN]; int nt=0; while(fscanf(f,"%63s",b)==1){ if(nt>=MAXN*MAXN){ printf("RESULT error grid larger than %dx%d\n",MAXN,MAXN); return 3; } tok[nt++]=b[0]; } fclose(f); N=(int)(sqrt(nt)+0.5); if(N<3||N*N!=nt){ printf("RESULT error the grid file is not square (%d squares)\n",nt); return 3; }
 for(int r=0;r<N;r++)for(int c=0;c<N;c++){char ch=tok[r*N+c]; fixedc[r][c]=(ch=='.'||ch=='_')?0:(ch>='A'&&ch<='Z'?ch+32:ch);}
 load_dict(argv[3]);
 // precompute okR (fill runs over LONGMAX are not allowed: a run with an open square is fill)
 int LM=LONGMAX;
 for(int d=0;d<2;d++) for(int line=0;line<N;line++) for(int s=0;s<N;s++) for(int e=s+2;e<N;e++){ char p[MAXN+1]; int n=0,bad=0; for(int i=s;i<=e;i++){int r,c; cellat(d,line,i,&r,&c); char ch=fixedc[r][c]; p[n++]=ch?ch:'?';} p[n]=0;
   int r,c; if(s>0){cellat(d,line,s-1,&r,&c); if(fixedc[r][c]) bad=1;} if(e<N-1){cellat(d,line,e+1,&r,&c); if(fixedc[r][c]) bad=1;}
   int open=0; for(int i=0;i<n;i++) if(p[i]=='?') open=1;
   okR[d][line][s][e]= (!bad && e-s+1<=MAXFILL && !(LM&&open&&e-s+1>LM) && patmask(p)[0])?1:0; }
 int R,C,D; char w[64];
 for(int rsN=0;rsN<restarts;rsN++){
  memset(st,-1,sizeof st); memset(lvl,0,sizeof lvl); memset(rs,-1,sizeof rs); memset(re,-1,sizeof re); memset(rlvl,0,sizeof rlvl); for(int r=0;r<N;r++)for(int c=0;c<N;c++) msk[r][c][0]=msk[r][c][1]=0x3ffffff;
  nblack=nwhite=0; ntr3=0; nodes3=0;
  // fixed theme letters white; theme runs determined; caps black
  for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(fixedc[r][c]){ st[r][c]=0; nwhite++; }
  f=fopen(argv[2],"r"); int okk=1; while(fscanf(f,"%63s %d %d %d",w,&R,&C,&D)==4){ CS t; csclr(&t); int line=D?C:R, s=D?R:C, e=s+strlen(w)-1; if(!assign_run(D,line,s,e,0,&t)) okk=0; } fclose(f);
  ntr3=0; // fixed: no undo below level 0
  if(!okk){ printf("theme layout inconsistent\n"); return 1; }
  if(argc>9){ FILE*sf=fopen(argv[9],"r"); char t[64]; for(int r=0;r<N;r++)for(int c=0;c<N;c++){ if(fscanf(sf,"%63s",t)!=1) return 1; char ch=t[0];
      if(ch=='?') continue; if(ch=='#'||ch=='.'){ if(!setst(r,c,1,0)&&st[r][c]!=1){ printf("state conflict\n"); return 1; } } else { if(!setst(r,c,0,0)&&st[r][c]!=0){ printf("state conflict\n"); return 1; } } } fclose(sf);
    // determine runs fully inside fixed region
    for(int d=0;d<2;d++) for(int line=0;line<N;line++){ int i=0; while(i<N){ int r,c; cellat(d,line,i,&r,&c); if(st[r][c]!=0){i++;continue;} int s0=i, fixedrun=1;
        while(i<N){ cellat(d,line,i,&r,&c); if(st[r][c]!=0) break; i++; }
        int e0=i-1; // bounded? before s0 and after e0 must be black or edge (not undecided)
        if(s0>0){ cellat(d,line,s0-1,&r,&c); if(st[r][c]!=1) fixedrun=0; } if(e0<N-1){ cellat(d,line,e0+1,&r,&c); if(st[r][c]!=1) fixedrun=0; }
        if(!fixedrun) continue; cellat(d,line,s0,&r,&c); if(rs[r][c][d]!=-1) continue; if(e0-s0+1<3){ printf("fixed short run outside window\n"); return 1; }
        CS t2; csclr(&t2); if(!assign_run(d,line,s0,e0,0,&t2)){ printf("fixed run infeasible (%d %d %d-%d)\n",d,line,s0,e0); return 1; } } }
    ntr3=0; int und=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) und+=st[r][c]==-1; if(rsN==0) fprintf(stderr,"LNS window cells %d\n",und); }
  if(rsN==0) fprintf(stderr,"N=%d fixed whites %d fixed blacks %d budget %d\n",N,nwhite,nblack,TB);
  CS cs; int res=search3(1,&cs);
  if(res==1) return 0;
  if(res==0){ printf("EXHAUSTED (no pattern exists under these rules)\n"); return 0; }
  if(rsN%10==0) fprintf(stderr,"restart %d: limit (leaves %ld acok %ld)\n",rsN,leaves,acok);
 }
 return 0; }
