// jointrep: region check + joint black-square/letter repair of a black-square pattern.
//   1. Regions: open (unlettered white) cells linked by shared slots; with theme letters fixed, separate regions fill independently.
//      Each region is filled on its own (other regions left open); this shows which region cannot be filled.
//   2. Window repair (Orca-style "wild" cells): pick a window around the failing slots (or, for a clean pattern that cannot be
//      filled, around the tightest slots of the failing region). Fill everything outside the window, leaving window cells open
//      (failing slots dropped, other slots through the window still checked). Then search letters AND black squares together
//      inside the window, with every outside letter fixed. Repeat with new outside fills and wider windows until time runs out.
// args: layoutgrid themeentries dict pattern TB seed secs
// env:  WR (window radius, default 2), WMAX (max open cells in a window, default 44), SOLVESECS (per leaf fill, default 0.3)
// output: REGIONS ..., REGIONFAIL ..., WINDOW ..., SOLVED + grid ('.' black), STATS ...
#include "aclib.h"
#include <math.h>
#include <time.h>
static double now_s(){ struct timespec ts; clock_gettime(CLOCK_MONOTONIC,&ts); return ts.tv_sec+ts.tv_nsec*1e-9; }
static double envd(const char*k,double d){ const char*v=getenv(k); return v?atof(v):d; }
char fixedc[MAXN][MAXN], capm[MAXN][MAXN], blk[MAXN][MAXN], fillc[MAXN][MAXN];
int TB; int RING=1;
void drop_slot(int s){ sdrop[s]=1; for(int i=0;i<sl[s].L;i++){ int r=sl[s].cr[i],c=sl[s].cc[i]; slotAt[r][c][sl[s].d]=-1; int t=sl[s].xs[i]; if(t>=0){ int j=sl[s].xp[i]; sl[t].xs[j]=-1; } sl[s].xs[i]=-1; } }
// grid from blk + fixed letters (+ optional filled letters outside the window)
void build_grid(int usefill){ for(int r=0;r<N;r++)for(int c=0;c<N;c++){ grid[r][c]=blk[r][c]?'#':(fixedc[r][c]?fixedc[r][c]:(usefill&&fillc[r][c]?fillc[r][c]:'.')); } }
// ---- regions of open cells
int reg[MAXN][MAXN], nreg, regsz[MAXN*MAXN];
int rfind(int*p,int x){ while(p[x]!=x){ p[x]=p[p[x]]; x=p[x]; } return x; }
void regions(){ static int p[MAXN*MAXN]; for(int i=0;i<N*N;i++) p[i]=i;
 for(int d=0;d<2;d++)for(int a=0;a<N;a++){ int b=0; while(b<N){ int r=d?b:a,c=d?a:b; if(blk[r][c]){b++;continue;} int first=-1; while(b<N&&!blk[d?b:a][d?a:b]){ int rr=d?b:a,cc=d?a:b; if(!fixedc[rr][cc]){ int k=rr*N+cc; if(first<0) first=k; else p[rfind(p,k)]=rfind(p,first);} b++; } } }
 int id[MAXN*MAXN]; for(int i=0;i<N*N;i++) id[i]=-1; nreg=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++){ reg[r][c]=-1; if(blk[r][c]||fixedc[r][c]) continue; int k=rfind(p,r*N+c); if(id[k]<0){ id[k]=nreg; regsz[nreg]=0; nreg++; } reg[r][c]=id[k]; regsz[id[k]]++; } }
// ---- run feasibility (some word fits the pattern) with the dictionary bitsets
uint64_t tb2[4096];
int fits(const char*p,int L){ if(L<3) return 0; if(L>MAXL||!lwn[L]) return 0; int nb=nbk[L]; for(int k=0;k<nb;k++) tb2[k]=~0ULL; if(lwn[L]%64) tb2[nb-1]=(1ULL<<(lwn[L]%64))-1;
 for(int i=0;i<L;i++) if(p[i]!='?'){ uint64_t*b=bits[L][i][p[i]-'a']; int any=0; for(int k=0;k<nb;k++){ tb2[k]&=b[k]; if(tb2[k]) any=1; } if(!any) return 0; } return 1; }
// ---- window state: st[r][c] = 0 undecided (window cell), 1 white, 2 black; outside cells are decided by blk
int win[MAXN][MAXN], st[MAXN][MAXN], ring[MAXN][MAXN]; int wc[MAXN*MAXN][2], nwc;
static inline int isB(int r,int c){ return win[r][c]? st[r][c]==2 : blk[r][c]; }
static inline int isU(int r,int c){ return win[r][c]&&st[r][c]==0; }
static inline char letterAt(int r,int c){ if(fixedc[r][c]) return fixedc[r][c]; if(!win[r][c]&&!ring[r][c]&&fillc[r][c]) return fillc[r][c]; return '?'; }
// check the run through (r,c) in direction d, if fully decided: length >= 3 (every letter crossed, no 2-letter words) and a word fits
int runok(int r,int c,int d){ if(isB(r,c)||isU(r,c)) return 1;
 int a=d?r:c; while(a>0){ int rr=d?a-1:r,cc=d?c:a-1; if(isU(rr,cc)) return 1; if(isB(rr,cc)) break; a--; }
 int b=d?r:c; while(b<N-1){ int rr=d?b+1:r,cc=d?c:b+1; if(isU(rr,cc)) return 1; if(isB(rr,cc)) break; b++; }
 int L=b-a+1; if(L<3) return 0; char p[MAXN+1]; int touched=0;
 for(int k=a;k<=b;k++){ int rr=d?k:r,cc=d?c:k; p[k-a]=letterAt(rr,cc); if(win[rr][cc]) touched=1; } p[L]=0;
 return touched? fits(p,L) : 1; }
int localok(int r,int c){ // runs that may have become decided by setting (r,c)
 const int dd[5][2]={{0,0},{0,1},{0,-1},{1,0},{-1,0}};
 for(int k=0;k<5;k++){ int rr=r+dd[k][0],cc=c+dd[k][1]; if(rr<0||cc<0||rr>=N||cc>=N) continue; if(!runok(rr,cc,0)||!runok(rr,cc,1)) return 0; }
 return 1; }
int connected_all(){ static int seen[MAXN][MAXN]; memset(seen,0,sizeof seen); int q[MAXN*MAXN][2],h=0,t=0,tot=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!isB(r,c)){ tot++; if(!t){ q[t][0]=r;q[t][1]=c;t++;seen[r][c]=1; } }
 while(h<t){ int r=q[h][0],c=q[h][1]; h++; const int dd[4][2]={{0,1},{1,0},{0,-1},{-1,0}}; for(int k=0;k<4;k++){ int a=r+dd[k][0],b=c+dd[k][1]; if(a>=0&&b>=0&&a<N&&b<N&&!isB(a,b)&&!seen[a][b]){ seen[a][b]=1; q[t][0]=a;q[t][1]=b;t++; } } }
 return t==tot; }
long leaves=0, fillcalls=0; double t_end, solvesecs; int solvedL=0; int outside_black;
void print_grid_solution(){ printf("SOLVED letters %d/%d (%.1f%%)\n",solvedL,N*N,100.0*solvedL/(N*N)); print_solution(stdout); fflush(stdout); }
// try to fill the whole grid with the window's black squares as decided (outside letters fixed)
int try_fill(){ fillcalls++;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++){ wild[r][c]=0; grid[r][c]=isB(r,c)?'#':(letterAt(r,c)!='?'?letterAt(r,c):'.'); }
 if(!setup_grid()) return 0; double ls; if(!root_ac(&ls)) return 0;
 int res=solve(solvesecs); if(res==1){ int L=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) L+=!isB(r,c); solvedL=L; print_grid_solution(); return 1; } return 0; }
int nblack_win;
int dfs(int i){
 if(now_s()>t_end) return -1;
 if(i==nwc){ leaves++; if(outside_black+nblack_win>TB) return 0; if(!connected_all()) return 0; return try_fill(); }
 int r=wc[i][0],c=wc[i][1]; int pref=blk[r][c]?2:1; int order[2]={pref,3-pref}; if(rand()%5==0){ order[0]=3-pref; order[1]=pref; }
 for(int k=0;k<2;k++){ int v=order[k]; if(v==2&&outside_black+nblack_win+1>TB) continue;
   st[r][c]=v; if(v==2) nblack_win++;
   if(localok(r,c)){ int res=dfs(i+1); if(res) { if(v==2) nblack_win--; st[r][c]=0; return res; } }
   if(v==2) nblack_win--; st[r][c]=0; }
 return 0; }
// ---- full AC with wiped-out slots counted (continues past wipeouts)
int wiped[MAXS];
int ac_wipes(){ int q[MAXS]; for(int s=0;s<ns;s++){ q[s]=s; inq[s]=1; wiped[s]=!cnt[s]; } int nd=0; for(int s=0;s<ns;s++) nd+=wiped[s];
 while(1){ int best=-1; for(int s=0;s<ns;s++) if(inq[s]&&!wiped[s]&&(best<0||cnt[s]<cnt[best])) best=s; if(best<0) break; inq[best]=0;
  for(int i=0;i<sl[best].L;i++){ int t=sl[best].xs[i]; if(t<0||wiped[t]) continue; int m=letmask(best,i); int rr=restrict_(t,sl[best].xp[i],m); if(rr<0){ wiped[t]=1; nd++; } else if(rr>0) inq[t]=1; } }
 for(int s=0;s<ns;s++) inq[s]=0; return nd; }
int main(int argc,char**argv){
 if(argc<8){ fprintf(stderr,"usage: jointrep layout theme dict pattern TB seed secs\n"); return 1; }
 TB=atoi(argv[5]); srand(atoi(argv[6])); double secs=atof(argv[7]); double T0=now_s(); double T_all=T0+secs;
 int DROPALL=(int)envd("DROPALL",1); int CHECKEDGE=(int)envd("CHECKEDGE",1); RING=(int)envd("RING",1); int WR0=(int)envd("WR",2), WMAX=(int)envd("WMAX",44); solvesecs=envd("SOLVESECS",0.3);
 FILE*f=fopen(argv[1],"r"); char b[64]; char tok[MAXN*MAXN]; int nt=0; while(fscanf(f,"%63s",b)==1) tok[nt++]=b[0]; fclose(f); N=(int)(sqrt(nt)+0.5);
 for(int r=0;r<N;r++)for(int c=0;c<N;c++){ char ch=tok[r*N+c]; fixedc[r][c]=(ch>='A'&&ch<='Z')?ch+32:((ch>='a'&&ch<='z')?ch:0); }
 f=fopen(argv[2],"r"); char w[64]; int R,C,D; while(fscanf(f,"%63s %d %d %d",w,&R,&C,&D)==4){ int L=strlen(w),dr=D,dc=1-D; int a=R-dr,bb=C-dc; if(a>=0&&bb>=0) capm[a][bb]=1; a=R+dr*L; bb=C+dc*L; if(a<N&&bb<N) capm[a][bb]=1; } fclose(f);
 load_dict(argv[3]);
 f=fopen(argv[4],"r"); for(int r=0;r<N;r++)for(int c=0;c<N;c++){ if(fscanf(f,"%63s",b)!=1){ fprintf(stderr,"bad pattern\n"); return 1; } blk[r][c]=(b[0]=='.'||b[0]=='#')&&!fixedc[r][c]; } fclose(f);
 // 1. regions
 regions(); printf("REGIONS %d",nreg); for(int i=0;i<nreg;i++) printf(" %d",regsz[i]); printf("\n");
 build_grid(0);
 if(!setup_grid()){ printf("NOTE some slot has no word at all\n"); }
 int nw0=ac_wipes(); printf("WIPES %d\n",nw0);
 // which regions fail on their own (only meaningful for patterns that pass propagation)
 int failreg=-1;
 if(nw0==0 && nreg>0){
   for(int g=0;g<nreg && now_s()<T_all;g++){
     build_grid(0); for(int r=0;r<N;r++)for(int c=0;c<N;c++) wild[r][c]=(reg[r][c]>=0&&reg[r][c]!=g);
     if(!setup_grid()){ failreg=g; break; } double ls; if(!root_ac(&ls)){ failreg=g; printf("REGIONFAIL %d propagation\n",g); break; }
     double left=T_all-now_s(); int res=solve(fmin(left*0.25/(nreg),10.0)+0.5);
     printf("REGION %d size %d -> %s\n",g,regsz[g],res==1?"fills":res==0?"cannot be filled":"undecided"); fflush(stdout);
     if(res==0){ failreg=g; printf("REGIONFAIL %d\n",g); break; }
     if(res==1&&nreg==1){ for(int r=0;r<N;r++)for(int c=0;c<N;c++) wild[r][c]=0; solvedL=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) solvedL+=!blk[r][c]; print_grid_solution(); return 0; }
   }
   memset(wild,0,sizeof wild);
   if(failreg<0){ // every region fills alone: the whole grid fills (regions are independent)
     build_grid(0); if(setup_grid()){ double ls; if(root_ac(&ls)&&solve(fmax(1,T_all-now_s()))==1){ solvedL=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) solvedL+=!blk[r][c]; print_grid_solution(); return 0; } } }
 }
 // diagnose (MODE=diag, the default): run a fill attempt (in the failing region if there is one) and report the slots that ran out
 // of words most often ("hot" slots): the place to change black squares for a clean pattern that cannot be filled
 if(nw0==0 && !getenv("JOINT")){
   build_grid(0); for(int r=0;r<N;r++)for(int c=0;c<N;c++) wild[r][c]=(failreg>=0&&reg[r][c]>=0&&reg[r][c]!=failreg);
   setup_grid(); double ls; int ok=root_ac(&ls); int res=ok? solve(fmax(0.5,fmin(envd("DIAGSECS",4),T_all-now_s()))) : 0;
   if(res==1&&failreg<0){ memset(wild,0,sizeof wild); solvedL=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) solvedL+=!blk[r][c]; print_grid_solution(); return 0; }
   int ord[MAXS],no=0; for(int s=0;s<ns;s++) if(sheat[s]>0) ord[no++]=s;
   for(int i=0;i<no;i++)for(int j=i+1;j<no;j++) if(sheat[ord[j]]>sheat[ord[i]]){int t=ord[i];ord[i]=ord[j];ord[j]=t;}
   for(int i=0;i<no&&i<6;i++){ int s=ord[i]; printf("HOT %d %d %d %d %ld\n",sl[s].r,sl[s].c,sl[s].d,sl[s].L,sheat[s]); }
   fflush(stdout); return 0;
 }
 // 2. window repair rounds (JOINT=1: experimental; outside letters fixed from one outside fill, so it rarely works on tight grids)
 int round=0; long totleaves=0;
 while(now_s()<T_all){
   round++;
   // seed slots: wiped-out slots, else the tightest slots in the failing region (or anywhere)
   build_grid(0); setup_grid(); int nwp=ac_wipes(); int seeds[MAXS],nseed=0;
   if(nwp){ for(int s=0;s<ns;s++) if(wiped[s]) seeds[nseed++]=s; }
   else { build_grid(0); setup_grid(); double ls; root_ac(&ls);
     int cand[MAXS],nc=0; for(int s=0;s<ns;s++){ int inreg=failreg<0; for(int i=0;i<sl[s].L&&!inreg;i++) if(reg[sl[s].cr[i]][sl[s].cc[i]]==failreg) inreg=1; int open=0; for(int i=0;i<sl[s].L;i++) open+=!fixedc[sl[s].cr[i]][sl[s].cc[i]]; if(inreg&&open) cand[nc++]=s; }
     for(int i=0;i<nc;i++)for(int j=i+1;j<nc;j++) if(cnt[cand[j]]<cnt[cand[i]]){int t=cand[i];cand[i]=cand[j];cand[j]=t;}
     int k=nc<4?nc:4; if(k) seeds[nseed++]=cand[rand()%k]; }
   if(!nseed){ printf("NOTE nothing to repair\n"); break; }
   // the seed slots to work on this round (a random subset if many), and the window around them
   int use[MAXS],nu=0; for(int i=0;i<nseed;i++) use[nu++]=seeds[i];
   for(int i=nu-1;i>0;i--){ int j=rand()%(i+1); int t=use[i];use[i]=use[j];use[j]=t; }
   int WR=WR0+((round-1)/3)%2; memset(win,0,sizeof win); nwc=0; int open=0;
   for(int k=0;k<nu;k++){ int s=use[k]; int add=0, cells[MAXN*MAXN][2], na=0;
     for(int i=0;i<sl[s].L;i++) for(int a=sl[s].cr[i]-WR;a<=sl[s].cr[i]+WR;a++) for(int bq=sl[s].cc[i]-WR;bq<=sl[s].cc[i]+WR;bq++){
       if(a<0||bq<0||a>=N||bq>=N||win[a][bq]||fixedc[a][bq]||capm[a][bq]) continue; int dup=0; for(int q=0;q<na;q++) if(cells[q][0]==a&&cells[q][1]==bq) dup=1; if(!dup){ cells[na][0]=a; cells[na][1]=bq; na++; } }
     if(open+na>WMAX && open>0) continue;
     for(int q=0;q<na;q++){ win[cells[q][0]][cells[q][1]]=1; open++; add++; } }
   for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(win[r][c]){ wc[nwc][0]=r; wc[nwc][1]=c; nwc++; }
   printf("WINDOW round %d radius %d cells %d seeds %d\n",round,WR,nwc,nu); fflush(stdout);
   // step A: fill outside the window (window cells open, slots touching the window dropped). When that fails, grow the window
   //         around the slots that ran out of words most often during the failed search (conflict-driven), and try again.
   int resA=0; double ls;
   for(int grow=0; grow<12 && now_s()<T_all; grow++){
     build_grid(0); for(int r=0;r<N;r++)for(int c=0;c<N;c++) wild[r][c]=win[r][c];
     setup_grid(); int dropl[MAXS],ndl=0;
     // slots wholly inside the window (outside the fixed letters) are dropped; slots crossing the window's edge stay as checks,
     // so outside letters remain compatible with some word through the window (CHECKEDGE=0 drops them too)
     for(int s=0;s<ns;s++){ int touch=0, inside=1; for(int i=0;i<sl[s].L;i++){ int r=sl[s].cr[i],c=sl[s].cc[i]; if(win[r][c]) touch=1; else if(!fixedc[r][c]) inside=0; }
       if(touch&&(inside||!CHECKEDGE)) dropl[ndl++]=s; }
     for(int i=0;i<ndl;i++) drop_slot(dropl[i]);
     int okA=root_ac(&ls); resA=okA? solve(fmin(2.0,fmax(0.2,T_all-now_s()))) : 0;
     if(resA==1) break;
     // hottest active slot (most wipeouts), else any wiped one
     int hot=-1; for(int s=0;s<ns;s++) if(!sdrop[s]&&(hot<0||sheat[s]>sheat[hot])) hot=s;
     if(hot<0||(!okA&&sheat[hot]==0)){ for(int s=0;s<ns;s++) if(!sdrop[s]&&!cnt[s]){ hot=s; break; } }
     if(hot<0) break;
     int add=0; for(int i=0;i<sl[hot].L;i++) for(int a2=sl[hot].cr[i]-1;a2<=sl[hot].cr[i]+1;a2++) for(int b2=sl[hot].cc[i]-1;b2<=sl[hot].cc[i]+1;b2++){
       if(a2<0||b2<0||a2>=N||b2>=N||win[a2][b2]||fixedc[a2][b2]||capm[a2][b2]) continue; win[a2][b2]=1; add++; }
     nwc=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(win[r][c]){ wc[nwc][0]=r; wc[nwc][1]=c; nwc++; }
     printf("GROW round %d: window now %d cells (added the slot at row %d col %d %s, %ld wipeouts)\n",round,nwc,sl[hot].r+1,sl[hot].c+1,sl[hot].d?"down":"across",sheat[hot]); fflush(stdout);
     if(nwc>WMAX*2) break;
   }
   if(resA!=1){ printf("OUTSIDE round %d: no fill outside the window\n",round); memset(wild,0,sizeof wild); continue; }
   memset(fillc,0,sizeof fillc);
   for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!blk[r][c]&&!fixedc[r][c]&&!win[r][c]){ int m=cellmask(r,c); fillc[r][c]=m?'a'+__builtin_ctz(m):0; }
   memset(wild,0,sizeof wild);
   if(getenv("ORACLE")){ FILE*of=fopen(getenv("ORACLE"),"r"); char tk[8]; for(int r=0;r<N;r++)for(int c=0;c<N;c++){ if(fscanf(of,"%7s",tk)!=1) break; if(!win[r][c]&&!blk[r][c]&&!fixedc[r][c]&&tk[0]!='.') fillc[r][c]=tk[0]|32; } fclose(of); }
   memset(ring,0,sizeof ring); int nring=0;   // letters near the window are re-solved at each leaf (their black squares stay)
   for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!win[r][c]&&!blk[r][c]&&!fixedc[r][c]){ int nearw=0; for(int a2=r-RING;a2<=r+RING&&!nearw;a2++) for(int b2=c-RING;b2<=c+RING;b2++) if(a2>=0&&b2>=0&&a2<N&&b2<N&&win[a2][b2]){ nearw=1; break; } if(nearw){ ring[r][c]=1; nring++; } }
   printf("OUTSIDE round %d: filled outside a window of %d cells (%d letters around it left open)\n",round,nwc,nring); fflush(stdout);
   // step B: letters and black squares together inside the window
   outside_black=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!win[r][c]&&blk[r][c]) outside_black++;
   for(int r=0;r<N;r++)for(int c=0;c<N;c++) st[r][c]=0; nblack_win=0;
   double tB=fmin(T_all, now_s()+fmax(2.0,secs/6)); t_end=tB; leaves=0;
   int res=dfs(0); totleaves+=leaves;
   printf("JOINT round %d: %ld black-square layouts of the window tried, %ld fills attempted -> %s\n",round,leaves,fillcalls,res==1?"SOLVED":res<0?"time":"none");
   fflush(stdout);
   if(res==1) return 0;
 }
 printf("STATS rounds %d leaves %ld fills %ld\n",round,totleaves,fillcalls);
 return 0; }
