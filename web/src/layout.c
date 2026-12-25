#include <math.h>

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#define MAXN 25
#define MAXG 64
// runtime parameters (env vars of the same name), defaults = strategy S5E
int N=21, XSW=20, XMIN=0, XW=0, CONNREQ=0, EM=1, EDGEL=5, LONGL=10, DVW=20, CRW=8, UXW=400, SWW=60, CAPW=30, EDW=30;
const char** M[MAXG]; const char** LOW[MAXG]; int NG=0, NL=0;
static void load_groups(const char*fn){ FILE*f=fopen(fn,"r"); if(!f){printf("ERROR no groups file\n");exit(1);} static char line[1<<17];
 while(fgets(line,sizeof line,f)){ char*tok[2000]; int n=0; char*t=strtok(line," \t\r\n"); while(t&&n<1999){tok[n++]=t;t=strtok(0," \t\r\n");}
  if(n<2) continue; const char**arr=calloc(n,sizeof(char*)); int k=0; for(int i=1;i<n;i++) if((int)strlen(tok[i])<=N) arr[k++]=strdup(tok[i]); arr[k]=0;
  if(!k){ printf("ERROR theme family \"%s\" has no word that fits a %dx%d grid\n",tok[1],N,N); exit(1); }
  if(NG+NL>=MAXG){ printf("ERROR too many theme families (at most %d)\n",MAXG); exit(1); }
  if(!strcmp(tok[0],"low")) LOW[NL++]=arr; else M[NG++]=arr; } fclose(f); }
static double wall_end=0; static double now_s(){ struct timespec ts; clock_gettime(CLOCK_MONOTONIC,&ts); return ts.tv_sec+ts.tv_nsec*1e-9; }
static int envi(const char*k,int d){ char*v=getenv(k); return v?atoi(v):d; }
#define BANROW -100
int NT;
const char** G[MAXG];
char g[MAXN][MAXN]; unsigned char occ[MAXN][MAXN]; // bit0 across word, bit1 down word
char **dict; int nd=0;
int cmpstr(const void*a,const void*b){return strcmp(*(char**)a,*(char**)b);}
int iscommon(const char*s){const char*k=s;return bsearch(&k,dict,nd,sizeof(char*),cmpstr)!=NULL;}
int U[MAXG],W[MAXG],R[MAXG],C[MAXG],D[MAXG];
typedef struct{int x,w,r,c,d,e;}Cand;
// local check for placing w at r,c,d. returns crossings or -1
int fits(const char*w,int r,int c,int d){
 int dr=d,dc=1-d,L=strlen(w),er=r+dr*(L-1),ec=c+dc*(L-1);
 if(r<0||c<0||er>=N||ec>=N) return -1;
 if(L>EDGEL && (r<EM||c<EM||er>N-1-EM||ec>N-1-EM)) return -1;
 if(d==0&&r==BANROW) return -1;
 int pr=r-dr,pc=c-dc; if(pr>=0&&pc>=0&&g[pr][pc]) return -1;
 int nr=er+dr,nc=ec+dc; if(nr<N&&nc<N&&g[nr][nc]) return -1;
 int x=0; unsigned char bit=d?2:1, pbit=d?1:2;
 for(int i=0;i<L;i++){int rr=r+dr*i,cc=c+dc*i;
  if(g[rr][cc]){ if(g[rr][cc]!=w[i]) return -1; if(occ[rr][cc]&bit) return -1; x++; continue; }
  // perpendicular run
  int pdr=dc,pdc=dr; char run[N+2]; int n=0;
  int sr=rr,sc=cc; while(sr-pdr>=0&&sc-pdc>=0&&g[sr-pdr][sc-pdc]){sr-=pdr;sc-=pdc;}
  int tr=sr,tc=sc; int bad=0;
  while(tr<N&&tc<N&&(g[tr][tc]||(tr==rr&&tc==cc))){  if(!(tr==rr&&tc==cc)&&(occ[tr][tc]&pbit)) {bad=1;break;} run[n++]=(tr==rr&&tc==cc)?w[i]:g[tr][tc]; tr+=pdr;tc+=pdc;}
  if(bad) return -1;
  if(n>=2){ run[n]=0; if(!iscommon(run)) return -1; if(d==1&&rr==BANROW) return -1; }
 }
 if(x==L) return -1;
 return x;
}
void put(const char*w,int r,int c,int d){int L=strlen(w);for(int i=0;i<L;i++){g[r+d*i][c+(1-d)*i]=w[i];occ[r+d*i][c+(1-d)*i]|=(d?2:1);}}
void rebuild(){memset(g,0,sizeof g);memset(occ,0,sizeof occ);for(int i=0;i<NT;i++)if(U[i])put(G[i][W[i]],R[i],C[i],D[i]);}
int border(int r,int c){return (r==0||c==0||r==N-1||c==N-1);}
int corner(int r,int c){return (r==0||r==N-1)&&(c==0||c==N-1);}
int edgescore(){int s=0;for(int r=0;r<N;r++)for(int c=0;c<N;c++)if(g[r][c]){if(corner(r,c))s+=15;else if(border(r,c))s+=2;}return s;}
int validate(){ // full grid
 for(int d=0;d<2;d++)for(int a=0;a<N;a++){int b=0;while(b<N){int r=d?b:a,c=d?a:b; if(!g[r][c]){b++;continue;} int s=b; char run[N+1];int n=0; while(b<N&&g[d?b:a][d?a:b]){run[n++]=g[d?b:a][d?a:b];b++;} run[n]=0;
  if(n<2) continue;
  int sr=d?s:a,sc=d?a:s; int isw=0;
  for(int i=0;i<NT;i++) if(U[i]&&D[i]==d&&R[i]==sr&&C[i]==sc&&!strcmp(G[i][W[i]],run)) isw=1;
  if(d==0&&a==BANROW) return 0;
  if(!isw){ if(!iscommon(run)) return 0; }
 }}
 return 1;
}
int connected(){static int seen[MAXN][MAXN],q[MAXN*MAXN][2]; memset(seen,0,sizeof seen); int h=0,t=0,tot=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++)if(g[r][c]){tot++; if(!t){q[t][0]=r;q[t][1]=c;t++;seen[r][c]=1;}}
 while(h<t){int r=q[h][0],c=q[h][1];h++;int dd[4][2]={{0,1},{1,0},{0,-1},{-1,0}};
  for(int k=0;k<4;k++){int a=r+dd[k][0],b=c+dd[k][1]; if(a>=0&&b>=0&&a<N&&b<N&&g[a][b]&&!seen[a][b]){seen[a][b]=1;q[t][0]=a;q[t][1]=b;t++;}}}
 return t==tot;}
int count(){int n=0;for(int i=0;i<NG;i++)n+=U[i];return n;}
int caps(){static char m[MAXN][MAXN]; memset(m,0,sizeof m); int n=0; for(int i=0;i<NT;i++) if(U[i]){int L=strlen(G[i][W[i]]),dr=D[i],dc=1-D[i]; int a=R[i]-dr,b=C[i]-dc; if(a>=0&&b>=0&&!m[a][b]){m[a][b]=1;n++;} a=R[i]+dr*L;b=C[i]+dc*L; if(a<N&&b<N&&!m[a][b]){m[a][b]=1;n++;}} return n;}

int capm[MAXN][MAXN];
int caps2(){ memset(capm,0,sizeof capm); int n=0;
 for(int d=0;d<2;d++)for(int a=0;a<N;a++){int b=0;while(b<N){int r=d?b:a,c=d?a:b; if(!g[r][c]){b++;continue;} int s0=b; while(b<N&&g[d?b:a][d?a:b]) b++; int L=b-s0; if(L<2) continue;
   int pr=s0-1, nx=b; if(pr>=0){int rr=d?pr:a,cc=d?a:pr; if(!capm[rr][cc]){capm[rr][cc]=1;n++;}} if(nx<N){int rr=d?nx:a,cc=d?a:nx; if(!capm[rr][cc]){capm[rr][cc]=1;n++;}} }}
 return n;}
int unx(){ int bad=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(g[r][c]) for(int d=0;d<2;d++){
   int dr=d,dc=1-d; // run of letters through cell in dir d
   int a=0; int rr=r-dr,cc=c-dc; while(rr>=0&&cc>=0&&g[rr][cc]){a++;rr-=dr;cc-=dc;}
   int b=0; rr=r+dr;cc=c+dc; while(rr<N&&cc<N&&g[rr][cc]){b++;rr+=dr;cc+=dc;}
   if(a+b+1>=2) continue; // already crossed by a run
   int e1=0; rr=r-dr;cc=c-dc; while(rr>=0&&cc>=0&&!capm[rr][cc]){e1++;rr-=dr;cc-=dc;}
   int e2=0; rr=r+dr;cc=c+dc; while(rr<N&&cc<N&&!capm[rr][cc]){e2++;rr+=dr;cc+=dc;}
   if(e1+e2+1<3) bad++;
 }
 return bad;}
int sandw(){int n=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!g[r][c]&&!capm[r][c]){ if(r>0&&r<N-1&&g[r-1][c]&&g[r+1][c]) n++; if(c>0&&c<N-1&&g[r][c-1]&&g[r][c+1]) n++; } return n;}

int crowd(){ int n=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(g[r][c]) for(int d=0;d<2;d++){
   int dr=d,dc=1-d;
   int rr=r-dr,cc=c-dc; int a=(rr>=0&&cc>=0&&g[rr][cc]); rr=r+dr;cc=c+dc; int b=(rr<N&&cc<N&&g[rr][cc]);
   if(a||b) continue; // already part of a run in dir d
   for(int k=2;k<=3;k++){ int r1=r-dr*k,c1=c-dc*k,r2=r+dr*k,c2=c+dc*k;
     if(r1>=0&&c1>=0&&g[r1][c1]) n+=(k==2?2:1); if(r2<N&&c2<N&&g[r2][c2]) n+=(k==2?2:1); }
 }
 return n;}
int divpen(){ int p=0; for(int i=0;i<NT;i++) if(U[i]){ int L=strlen(G[i][W[i]]); if(L<LONGL) continue; int line=D[i]?C[i]:R[i]; int lines[3]={N/4,N/2,(3*N)/4}; int best=99; for(int k=0;k<3;k++){int dd=abs(line-lines[k]); if(dd<best)best=dd;} int mid=(D[i]?R[i]:C[i])+L/2; p+=best*2+abs(mid-N/2); } return p; }

// crossing-support proxy: for theme letters needing a crossing, sum over feasible run positions of
// #dictionary words (len 3..9) with that letter at that position; returns sum of log10(1+support)*100.
int cntLP[10][10][26];
void build_cnt(){ for(int i=0;i<nd;i++){ int L=strlen(dict[i]); if(L<3||L>9) continue; for(int p=0;p<L;p++){ int ch=dict[i][p]-'a'; if(ch>=0&&ch<26) cntLP[L][p][ch]++; } } }
int xsupport(){ double tot=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(g[r][c]) for(int d=0;d<2;d++){
   int dr=d,dc=1-d; int pr=r-dr,pc=c-dc,nr=r+dr,nc=c+dc;
   if((pr>=0&&pc>=0&&g[pr][pc])||(nr<N&&nc<N&&g[nr][nc])) continue;
   int lo=0; while(1){int rr=r-dr*(lo+1),cc=c-dc*(lo+1); if(rr<0||cc<0||capm[rr][cc]) break; lo++; if(lo>8) break;}
   int hi=0; while(1){int rr=r+dr*(hi+1),cc=c+dc*(hi+1); if(rr>=N||cc>=N||capm[rr][cc]) break; hi++; if(hi>8) break;}
   long sup=0; int ch=g[r][c]-'a';
   for(int s0=-lo;s0<=0;s0++) for(int e=0;e<=hi;e++){ int L=e-s0+1; if(L<3||L>9) continue;
     // reject runs whose cells contain other theme letters (crowding) except this one -> they are much harder
     int other=0; for(int k=s0;k<=e;k++){ if(k==0) continue; int rr=r+dr*k,cc=c+dc*k; if(g[rr][cc]) other++; }
     long n=cntLP[L][-s0][ch]; if(other) n/= (other*8); sup+=n; }
   tot+=log10(1.0+sup); }
 return (int)(tot*100); }
int FX[64];
int lastunx=0;
int edgeneed(){ int n=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++){ if(!g[r][c]) continue;
  if(!(r>0&&g[r-1][c]) && !(r<N-1&&g[r+1][c]) && (r<=1||r>=N-2)) n++;
  if(!(c>0&&g[r][c-1]) && !(c<N-1&&g[r][c+1]) && (c<=1||c>=N-2)) n++; } return n; }
// score-v3 terms (2026-12-22 analysis): one-square gaps between theme letters in a row/column (worse), and the average room for
// the crossing run of each theme letter that still needs one (better). Weights GPW (per gap) and RMW (per unit of average room).
int GPW=60, RMW=77;
int gap1(){ int n=0; for(int d=0;d<2;d++)for(int a=0;a<N;a++){ int prev=-9; for(int b=0;b<N;b++) if(d?g[b][a]:g[a][b]){ if(b-prev==2) n++; prev=b; } } return n; }
int roomterm(){ long tot=0; int need=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++){ if(!g[r][c]) continue;
  for(int d=0;d<2;d++){ int dr=d,dc=1-d; if((r-dr>=0&&c-dc>=0&&g[r-dr][c-dc])||(r+dr<N&&c+dc<N&&g[r+dr][c+dc])) continue; need++;
   int lo=0; while(1){int rr=r-dr*(lo+1),cc=c-dc*(lo+1); if(rr<0||cc<0||capm[rr][cc]) break; lo++;}
   int hi=0; while(1){int rr=r+dr*(hi+1),cc=c+dc*(hi+1); if(rr>=N||cc>=N||capm[rr][cc]) break; hi++;}
   tot+=lo+hi+1; } }
 return need? (int)(RMW*tot/need) : 0; }
// ---- line check (same as linesFeasible in engine.js): theme letters white, caps (capm, from caps2) black; every white run in a
// line 3+ long (an all-letter run 2+), a run with an open cell at most cap long; lines solved repeatedly, fixing cells that are
// white (black) in every valid line. 0 = no black-square pattern can exist under these rules. LONGMAX env (0 = only the 3+ rule).
int LONGMAX=0, LFW=0; long lchecks=0, lfails=0;
static unsigned char Fs[MAXN+1][2*(MAXN+2)], Gs[MAXN+1][2*(MAXN+2)];
static int endok_(int r,int h){ return r==0||r>=3||(r>=2&&!h); }
static int solveline(const unsigned char*cl,int cap,unsigned char*cb,unsigned char*cw){
 int S=2*(N+2); memset(Fs,0,sizeof Fs); memset(Gs,0,sizeof Gs); Fs[0][0]=1;
 for(int i=0;i<N;i++){ int c=cl[i]; for(int x=0;x<S;x++){ if(!Fs[i][x]) continue; int r=x>>1,h=x&1;
   if(c!=3){ int r2=r+1,h2=h|(c!=1); if(!(h2&&r2>cap)&&r2<=N) Fs[i+1][r2<<1|h2]=1; }
   if((c<1||c==3)&&endok_(r,h)) Fs[i+1][0]=1; } }
 int any=0; for(int x=0;x<S;x++) if(Fs[N][x]&&endok_(x>>1,x&1)){ Gs[N][x]=1; any=1; } if(!any) return 0;
 memset(cb,0,N); memset(cw,0,N);
 for(int i=N-1;i>=0;i--){ int c=cl[i]; for(int x=0;x<S;x++){ if(!Fs[i][x]) continue; int r=x>>1,h=x&1;
   if(c!=3){ int r2=r+1,h2=h|(c!=1); if(!(h2&&r2>cap)&&r2<=N&&Gs[i+1][r2<<1|h2]){ Gs[i][x]=1; cw[i]=1; } }
   if((c<1||c==3)&&endok_(r,h)&&Gs[i+1][0]){ Gs[i][x]=1; cb[i]=1; } } }
 return 1; }
int linesok(int cap){ // needs capm from caps2()
 static unsigned char st[MAXN][MAXN]; unsigned char cl[MAXN],cb[MAXN],cw[MAXN]; lchecks++;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) st[r][c]=capm[r][c]?3:(g[r][c]?1:0);
 int changed=1; while(changed){ changed=0;
  for(int d=0;d<2;d++)for(int a=0;a<N;a++){ for(int b=0;b<N;b++) cl[b]=d?st[b][a]:st[a][b];
   if(!solveline(cl,cap,cb,cw)){ lfails++; return 0; }
   for(int b=0;b<N;b++) if(cl[b]==0&&(!cb[b]||!cw[b])){ unsigned char v=cb[b]?3:2; if(d) st[b][a]=v; else st[a][b]=v; changed=1; } } }
 return 1; }
int score(){int s=0;for(int i=0;i<NT;i++)if(U[i])s+=(i<NG?1000:300)-W[i]*3; int cp=caps2(); lastunx=unx(); if(LFW&&count()==NG&&!linesok(LONGMAX>0?LONGMAX:N)) s-=LFW; return s-CAPW*cp-UXW*lastunx-SWW*sandw()-CRW*crowd()-DVW*divpen()-EDW*edgeneed()+XSW*xsupport()/100-GPW*gap1()+roomterm();}
#define MAXCAND 1000000
Cand cs[MAXCAND];
int gen(int gi){int n=0;for(int wi=0;G[gi][wi];wi++){const char*w=G[gi][wi];int L=strlen(w);if(L>N)continue;
 for(int d=0;d<2;d++)for(int r=0;r<N;r++)for(int c=0;c<N;c++){int x=fits(w,r,c,d); if(x>=XMIN&&n<MAXCAND){int e=0;for(int i=0;i<L;i++){int rr=r+d*i,cc=c+(1-d)*i; if(corner(rr,cc))e+=15;else if(border(rr,cc))e+=2;} cs[n].x=x;cs[n].w=wi;cs[n].r=r;cs[n].c=c;cs[n].d=d;cs[n].e=e;n++;}}}
 return n;}
void dump(const char*tag,int it,int sc){printf("%s it %d count %d score %d\n",tag,it,count(),sc);
 for(int i=0;i<NT;i++) if(U[i]) printf("  %s %d %d %c\n",G[i][W[i]],R[i],C[i],"AD"[D[i]]); else printf("  MISSING %s\n",G[i][0]);
 for(int r=0;r<N;r++){for(int c=0;c<N;c++)printf("%c ",g[r][c]?g[r][c]-32:'.');printf("\n");}fflush(stdout);}
int main(int argc,char**argv){
 FILE*f=fopen(getenv("DICT")?getenv("DICT"):"xw6.txt","r"); if(!f){ printf("ERROR no word list\n"); return 1; } char bb[64]; long dcap=1<<16; dict=malloc(sizeof(char*)*dcap); while(fscanf(f,"%63s",bb)==1){ if(nd>=dcap){ dcap*=2; dict=realloc(dict,sizeof(char*)*dcap); if(!dict){ printf("ERROR out of memory for the word list\n"); return 1; } } dict[nd++]=strdup(bb); } fclose(f); qsort(dict,nd,sizeof(char*),cmpstr); build_cnt();
 N=envi("N",21); XSW=envi("XSW",XSW); XMIN=envi("XMIN",XMIN); XW=envi("XW",XW); CONNREQ=envi("CONNREQ",CONNREQ); EM=envi("EM",EM);
 EDGEL=envi("EDGEL",EDGEL); LONGL=envi("LONGL",LONGL); DVW=envi("DVW",DVW); CRW=envi("CRW",CRW); UXW=envi("UXW",UXW); SWW=envi("SWW",SWW); CAPW=envi("CAPW",CAPW); EDW=envi("EDW",EDW); GPW=envi("GPW",GPW); RMW=envi("RMW",RMW);
 { char*wv=getenv("WALL"); if(wv) wall_end=now_s()+atof(wv); }
 LONGMAX=envi("LONGMAX",0); LFW=envi("LFW",0);   // off: in a test it gave 38% more usable layouts but only 48% got a starting pattern vs 73%
 load_groups(getenv("GROUPSFILE")?getenv("GROUPSFILE"):"groups.txt");
 NT=NG+NL; for(int i=0;i<NG;i++)G[i]=M[i]; for(int i=0;i<NL;i++)G[NG+i]=LOW[i];
 srand(atoi(argv[1])); long iters=atol(argv[2]);
 memset(U,0,sizeof U); U[0]=1;W[0]=0;R[0]=N/2;C[0]=(N-(int)strlen(G[0][0]))/2;D[0]=0; if(argc>3){D[0]=1;} rebuild();
 { char*sf=getenv("SEEDFILE"); if(sf){ FILE*h=fopen(sf,"r"); char w[64]; int r,c,d; for(int i=0;i<NT;i++) U[i]=0;
     while(fscanf(h,"%63s %d %d %d",w,&r,&c,&d)==4){ for(int i=0;i<NT;i++) for(int k=0;G[i][k];k++) if(!strcmp(G[i][k],w)&&!U[i]){U[i]=1;W[i]=k;R[i]=r;C[i]=c;D[i]=d;FX[i]=!getenv("NOFIX");} }
     fclose(h); rebuild(); } }
 int bestS=-1;
 int sU[MAXG],sW[MAXG],sR[MAXG],sC[MAXG],sD[MAXG];
 for(long it=0;it<iters;it++){
  if(wall_end>0 && now_s()>wall_end) break;
  memcpy(sU,U,sizeof U);memcpy(sW,W,sizeof W);memcpy(sR,R,sizeof R);memcpy(sC,C,sizeof C);memcpy(sD,D,sizeof D);
  int old=score();
  int k=1+rand()%4; for(int j=0;j<k;j++){int i=rand()%NT; if((count()>1||i>=NG)&&!FX[i]) U[i]=0;}
  rebuild();
  int ord[MAXG];for(int i=0;i<NT;i++)ord[i]=i;for(int i=NT-1;i>0;i--){int j=rand()%(i+1);int t=ord[i];ord[i]=ord[j];ord[j]=t;}
  for(int pass=0;pass<2;pass++)for(int kk=0;kk<NT;kk++){int gi=ord[kk];if(U[gi])continue;int n=gen(gi);if(!n)continue;
   int bi=0,bs=-1e9;for(int i=0;i<n;i++){int s=cs[i].x*XW-cs[i].w*3+rand()%12; if(s>bs){bs=s;bi=i;}}
   U[gi]=1;W[gi]=cs[bi].w;R[gi]=cs[bi].r;C[gi]=cs[bi].c;D[gi]=cs[bi].d;put(G[gi][W[gi]],R[gi],C[gi],D[gi]);}
  int ns=score(); int rr=rand()%1000; int tol=rr<3?1000:rr<50?300:rr<300?20:0;
  if(ns<old-tol||(CONNREQ&&!connected())||!validate()){memcpy(U,sU,sizeof U);memcpy(W,sW,sizeof W);memcpy(R,sR,sizeof R);memcpy(C,sC,sizeof C);memcpy(D,sD,sizeof D);rebuild();continue;}
  if(ns>bestS&&count()==NG&&lastunx==0&&(!LFW||linesok(LONGMAX>0?LONGMAX:N))){bestS=ns;dump("BEST",it,ns);}
 }
 fprintf(stderr,"LINECHECK checks %ld fails %ld\n",lchecks,lfails); }
