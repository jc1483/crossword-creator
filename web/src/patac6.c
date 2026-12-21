#include "aclib.h"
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

int ac_deadcount(){ // full propagation that continues past wipeouts; returns #slots with empty domain
 int q[MAXS]; for(int s=0;s<ns;s++){ q[s]=s; inq[s]=1; }
 int dead[MAXS]={0}; int nd=0; for(int s=0;s<ns;s++) if(!cnt[s]){dead[s]=1;nd++;}
 while(1){ int best=-1; for(int s=0;s<ns;s++) if(inq[s]&&!dead[s]&&(best<0||cnt[s]<cnt[best])) best=s; if(best<0) break; inq[best]=0;
  int s=best; for(int i=0;i<sl[s].L;i++){ int t=sl[s].xs[i]; if(t<0||dead[t]) continue; int m=letmask(s,i); int r=restrict_(t,sl[s].xp[i],m); if(r<0){ dead[t]=1; nd++; } else if(r>0) inq[t]=1; } }
 for(int s=0;s<ns;s++) inq[s]=0;
 return nd; }
long acoks=0; char bestblk[MAXN][MAXN]; int TBF; char fixedc[MAXN][MAXN]; char capm[MAXN][MAXN]; char blk[MAXN][MAXN];
int fr[MAXN*MAXN][2], nf;
int structural(){ int bad=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!blk[r][c]) for(int d=0;d<2;d++){
   int dr=d,dc=1-d,a=0,b=0,rr=r-dr,cc=c-dc; while(rr>=0&&cc>=0&&!blk[rr][cc]){a++;rr-=dr;cc-=dc;} rr=r+dr;cc=c+dc; while(rr<N&&cc<N&&!blk[rr][cc]){b++;rr+=dr;cc+=dc;}
   int L=a+b+1; if(L<3) bad+=(L==1?2:1); }
 return bad; }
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
 long rejected=0, wipeevals=0; int lastwipe=-1;
 #define EVAL(dd,wp,nb) ((dd)*DW + (wp)*WP + ((nb)>TBF?1000.0:0))
 int nbl0=0; for(int k=0;k<nf;k++) nbl0+=blk[fr[k][0]][fr[k][1]];
 int d0=deadcells(); int w0=99; if(!d0){ for(int rr=0;rr<N;rr++)for(int cc=0;cc<N;cc++) grid[rr][cc]=blk[rr][cc]?'#':(fixedc[rr][cc]?fixedc[rr][cc]:'.'); if(setup_grid()) w0=ac_deadcount(); }
 cur=EVAL(d0,d0?99:w0,nbl0); best=1e18;
 fprintf(stderr,"start: dead %d wipeouts %d blacks %d (budget %d)\n",d0,d0?-1:w0,nbl0,TBF);
 double wall_end=getenv("WALL")?now_s()+atof(getenv("WALL")):0; long itdone=0;
 for(long it=0;it<iters;it++){ itdone=it;
  if(wall_end>0 && (it&63)==0 && now_s()>wall_end) break;
  double T=T0*(1-(double)it/iters)+0.02;
  int i=rand()%nf; int r=fr[i][0],c=fr[i][1];
  int mr[3],mc[3],nm=0; mr[nm]=r;mc[nm]=c;nm++;
  int extra=rand()%3; for(int e=0;e<extra;e++){ int rr=r+rand()%5-2, cc=c+rand()%5-2; if(rr<0||cc<0||rr>=N||cc>=N) continue; if(fixedc[rr][cc]||capm[rr][cc]) continue; int dup=0; for(int q=0;q<nm;q++) if(mr[q]==rr&&mc[q]==cc) dup=1; if(!dup){mr[nm]=rr;mc[nm]=cc;nm++;} }
  for(int q=0;q<nm;q++) blk[mr[q]][mc[q]]^=1;
  int nbl=0; for(int k=0;k<nf;k++) nbl+=blk[fr[k][0]][fr[k][1]];
  if(nbl>TBF||structural()||!connected()){ for(int q=0;q<nm;q++) blk[mr[q]][mc[q]]^=1; rejected++; continue; }
  int d2=deadcells(); int wipe=99; int acpass=0;
  if(d2==0){ for(int rr=0;rr<N;rr++)for(int cc=0;cc<N;cc++) grid[rr][cc]=blk[rr][cc]?'#':(fixedc[rr][cc]?fixedc[rr][cc]:'.');
     if(setup_grid()){ wipe=ac_deadcount(); wipeevals++; if(wipe==0){ setup_grid(); double ls; if(root_ac(&ls)) acpass=1; else wipe=1; } } }
  double nc=EVAL(d2,wipe,nbl);
  if(nc<=cur||exp((cur-nc)/T)>(double)rand()/RAND_MAX){ cur=nc; lastwipe=wipe;
    if(acpass){ int L=0; for(int rr=0;rr<N;rr++)for(int cc=0;cc<N;cc++) L+=!blk[rr][cc];
      int res=solve(solsec); acoks++;
      fprintf(stderr,"it %ld blacks %d letters %d AC ok -> %s nodes %ld\n",it,nbl,L,res==1?"SOLVED":res<0?"timeout":"unsat",nodes);
      if(res==1&&L>bestL){ bestL=L; printf("SOLVED letters %d/%d (%.1f%%)\n",L,N*N,100.0*L/(N*N)); print_solution(stdout); fflush(stdout); } }
  } else for(int q=0;q<nm;q++) blk[mr[q]][mc[q]]^=1;
  if(cur<best){best=cur; memcpy(bestblk,blk,sizeof blk); fprintf(stderr,"it %ld cost %.2f dead %d wipeouts %d blacks %d (rejected %ld)\n",it,cur,d2,wipe==99?-1:wipe,nbl,rejected);}
 }
 fprintf(stderr,"ITERS %ld\n",itdone);
 dumpbest();
 return 0; }
