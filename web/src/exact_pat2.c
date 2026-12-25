#include "aclib.h"
#include <math.h>
#ifndef PRINTPAT
#define PRINTPAT 0
#endif
#ifndef STRUCT
#define STRUCT 0
#endif
#define HS (1<<20)
char *hk[HS]; int *hm[HS];
unsigned long hsh(const char*s){unsigned long h=1469598103934665603UL; while(*s){h^=(unsigned char)*s++; h*=1099511628211UL;} return h;}
uint64_t tb[8192];
int *patmask(const char*p){ unsigned long h=hsh(p)&(HS-1); while(hk[h]){ if(!strcmp(hk[h],p)) return hm[h]; h=(h+1)&(HS-1);} int L=strlen(p),nb=nbk[L];
 int *m=calloc(L+1,sizeof(int));
 if(L>MAXL||!lwn[L]){ hk[h]=strdup(p); hm[h]=m; return m; }
 for(int k=0;k<nb;k++) tb[k]=~0ULL; if(lwn[L]%64) tb[nb-1]=(1ULL<<(lwn[L]%64))-1;
 for(int i=0;i<L;i++) if(p[i]!='?') for(int k=0;k<nb;k++) tb[k]&=bits[L][i][p[i]-'a'][k];
 for(int i=0;i<L;i++) for(int l=0;l<26;l++){ uint64_t*b=bits[L][i][l]; for(int k=0;k<nb;k++) if(tb[k]&b[k]){m[i]|=1<<l;break;} }
 hk[h]=strdup(p); hm[h]=m; return m; }
unsigned char okA[MAXN][MAXN][MAXN], okD[MAXN][MAXN][MAXN];
char fixedc[MAXN][MAXN], capm[MAXN][MAXN]; signed char val[MAXN][MAXN]; int amask[MAXN][MAXN];
int availR[MAXN][MAXN], availD[MAXN][MAXN]; // non-cap cells strictly after (r,c) in that direction, until cap/edge
long deadpat=0; int TBF, freeBlacks; long nodes2, nodelimit; double fsec; int pfreeB; int bestL=0; long patterns=0, acok=0;
int connected(){ static int seen[MAXN][MAXN]; memset(seen,0,sizeof seen); int q[MAXN*MAXN][2],h=0,t=0,tot=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!val[r][c]){tot++; if(!t){q[t][0]=r;q[t][1]=c;t++;seen[r][c]=1;}}
 while(h<t){int r=q[h][0],c=q[h][1];h++; int dd[4][2]={{0,1},{1,0},{0,-1},{-1,0}}; for(int k=0;k<4;k++){int a=r+dd[k][0],b=c+dd[k][1]; if(a>=0&&b>=0&&a<N&&b<N&&!val[a][b]&&!seen[a][b]){seen[a][b]=1;q[t][0]=a;q[t][1]=b;t++;}}}
 return t==tot; }
// close across run ending at (r,c) of length L: check + store masks
int closeA(int r,int c,int L){ if(L==0) return 1; if(L<3) return 0; return okA[r][c-L+1][c]; char p[MAXN+1]; for(int i=0;i<L;i++){char ch=fixedc[r][c-L+1+i]; p[i]=ch?ch:'?';} p[L]=0; int*m=patmask(p); if(!m[0]) return 0; for(int i=0;i<L;i++) amask[r][c-L+1+i]=m[i]; return 1; }
int closeD(int r,int c,int L){ if(L==0) return 1; if(L<3) return 0; return okD[c][r-L+1][r]; char p[MAXN+1]; for(int i=0;i<L;i++){char ch=fixedc[r-L+1+i][c]; p[i]=ch?ch:'?';} p[L]=0; int*m=patmask(p); if(!m[0]) return 0; for(int i=0;i<L;i++){ if(!(amask[r-L+1+i][c]&m[i])) return 0; } return 1; }
#include "lineprop.h"
int colLen[MAXN];
void precompute_ok(){ char p[MAXN+1]; int LM=getenv("LONGMAX")?atoi(getenv("LONGMAX")):0;
 for(int r=0;r<N;r++) for(int s=0;s<N;s++) for(int e=s+2;e<N;e++){ int bad=0; for(int c=s;c<=e;c++) if(capm[r][c]) bad=1; if(bad) break; int n=0; for(int c=s;c<=e;c++){char ch=fixedc[r][c]; p[n++]=ch?ch:'?';} p[n]=0;
   // run must be bounded: before s and after e are black/edge -> fixed letters there would extend run
   if(s>0&&fixedc[r][s-1]) continue; if(e<N-1&&fixedc[r][e+1]) continue;
   int*m=patmask(p); okA[r][s][e]=m[0]?1:0; if(LM&&n>LM&&strchr(p,'?')) okA[r][s][e]=0; }
 for(int c=0;c<N;c++) for(int s=0;s<N;s++) for(int e=s+2;e<N;e++){ int bad=0; for(int r=s;r<=e;r++) if(capm[r][c]) bad=1; if(bad) break; int n=0; for(int r=s;r<=e;r++){char ch=fixedc[r][c]; p[n++]=ch?ch:'?';} p[n]=0;
   if(s>0&&fixedc[s-1][c]) continue; if(e<N-1&&fixedc[e+1][c]) continue;
   int*m=patmask(p); okD[c][s][e]=m[0]?1:0; if(LM&&n>LM&&strchr(p,'?')) okD[c][s][e]=0; } }
int canEndA(int r,int s,int c){ int maxe=c+availR[r][c]; for(int e=(c>s+2?c:s+2);e<=maxe;e++) if(okA[r][s][e]) return 1; return 0; }
int canEndD(int c,int s,int r){ int maxe=r+availD[r][c]; for(int e=(r>s+2?r:s+2);e<=maxe;e++) if(okD[c][s][e]) return 1; return 0; }
int leaf(){
 patterns++;
 if(!connected()) return 0;
 if(STRUCT==1){ printf("FEASIBLE\n"); return 1; }
 if(PRINTPAT){ printf("PATTERN\n"); for(int r=0;r<N;r++){for(int c=0;c<N;c++) printf("%c ",val[r][c]?'#':(fixedc[r][c]?fixedc[r][c]-32:'_')); printf("\n");} fflush(stdout); exit(0); }
 if(STRUCT==2){ // whole-grid dead check
   static int am[MAXN][MAXN]; for(int r=0;r<N;r++)for(int c=0;c<N;c++) am[r][c]=0x3ffffff;
   for(int d=0;d<2;d++)for(int a=0;a<N;a++){int b=0; while(b<N){int r=d?b:a,c=d?a:b; if(val[r][c]){b++;continue;} int s0=b; char p[MAXN+1]; int n=0; while(b<N&&!val[d?b:a][d?a:b]){char ch=fixedc[d?b:a][d?a:b]; p[n++]=ch?ch:'?'; b++;} p[n]=0;
     int*m=patmask(p); if(!m[0]){ deadpat++; return -3;} for(int i=0;i<n;i++){int rr=d?s0+i:a,cc=d?a:s0+i; am[rr][cc]&=m[i]; if(!am[rr][cc]){ deadpat++; return -3;} } }}
 }
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) grid[r][c]=val[r][c]?'#':(fixedc[r][c]?fixedc[r][c]:'.');
 if(!setup_grid()) return 0; double ls; if(!root_ac(&ls)) return 0; acok++;
 int L=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) L+=!val[r][c];
 int res=solve(fsec);
 fprintf(stderr,"pattern %ld (AC ok %ld): blacks %d letters %d -> %s nodes %ld\n",patterns,acok,N*N-L,L,res==1?"SOLVED":res==-1?"timeout":"unsat",nodes);
 if(STRUCT==2&&res!=1) return -3;
 if(res==1){ printf("SOLVED letters %d/%d (%.1f%%)\n",L,N*N,100.0*L/(N*N)); print_solution(stdout); fflush(stdout); return 1; }
 return 0; }
int dfs(int idx,int al){
 if(++nodes2>nodelimit) return -1;
 if(idx==N*N){ for(int c=0;c<N;c++) if(!closeD(N-1,c,colLen[c])) return 0; return leaf(); }
 int r=idx/N,c=idx%N;
 int opts[2],no=0;
 if(capm[r][c]||lpf[r][c]==2) opts[no++]=1; else if(fixedc[r][c]||lpf[r][c]==1) opts[no++]=0;
 else { int bf=(rand()%100)<pfreeB; if(bf){opts[no++]=1;opts[no++]=0;} else {opts[no++]=0;opts[no++]=1;} }
 int saveCol=colLen[c];
 for(int o=0;o<no;o++){ int v=opts[o];
  if(v==1){ if(!capm[r][c]&&freeBlacks>=TBF) continue;
    if(!closeA(r,c-1,al)) continue; if(!closeD(r-1,c,colLen[c])) continue;
    val[r][c]=1; colLen[c]=0; if(!capm[r][c]) freeBlacks++;
    int nal=0; int res;
    if(c==N-1) res=dfs(idx+1,0); else res=dfs(idx+1,nal);
    if(!capm[r][c]) freeBlacks--; colLen[c]=saveCol; val[r][c]=-1; if(res) return res;
  } else {
    if(al+1+availR[r][c]<3) continue; if(colLen[c]+1+availD[r][c]<3) continue;
    if(!canEndA(r,c-al,c)) continue; if(!canEndD(c,r-colLen[c],r)) continue;
    val[r][c]=0; colLen[c]=saveCol+1; int nal=al+1; int ok=1;
    if(c==N-1){ if(!closeA(r,c,nal)) ok=0; nal=0; }
    int res=0; if(ok) res=dfs(idx+1,c==N-1?0:nal);
    colLen[c]=saveCol; val[r][c]=-1; if(res) return res;
  }
 }
 return 0; }
int main(int argc,char**argv){
 // layoutgrid themeentries dict totalBlackTarget fillsecs nodelimit restarts seed pctBlackFirst
 int tbt=atoi(argv[4]); fsec=atof(argv[5]); nodelimit=atol(argv[6]); int restarts=atoi(argv[7]); srand(atoi(argv[8])); pfreeB=atoi(argv[9]);
 FILE*f=fopen(argv[1],"r"); char b[64]; char tok[MAXN*MAXN]; int nt=0; while(fscanf(f,"%63s",b)==1){ if(nt>=MAXN*MAXN){ printf("RESULT error grid larger than %dx%d\n",MAXN,MAXN); return 3; } tok[nt++]=b[0]; } fclose(f); N=(int)(sqrt(nt)+0.5); if(N<3||N*N!=nt){ printf("RESULT error the grid file is not square (%d squares)\n",nt); return 3; }
 for(int r=0;r<N;r++)for(int c=0;c<N;c++){char ch=tok[r*N+c]; fixedc[r][c]=(ch=='.'||ch=='_')?0:(ch>='A'&&ch<='Z'?ch+32:ch);}
 f=fopen(argv[2],"r"); char w[64]; int R,C,D; while(fscanf(f,"%63s %d %d %d",w,&R,&C,&D)==4){ int L=strlen(w),dr=D,dc=1-D; int a=R-dr,bb=C-dc; if(a>=0&&bb>=0) capm[a][bb]=1; a=R+dr*L; bb=C+dc*L; if(a<N&&bb<N) capm[a][bb]=1; } fclose(f);
 int caps=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) caps+=capm[r][c]; TBF=tbt-caps;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++){ int n=0; for(int cc=c+1;cc<N&&!capm[r][cc];cc++) n++; availR[r][c]=n; n=0; for(int rr=r+1;rr<N&&!capm[rr][c];rr++) n++; availD[r][c]=n; }
 if(STRUCT!=1) load_dict(argv[3]);
 precompute_ok(); fprintf(stderr,"N=%d caps=%d free-black budget=%d\n",N,caps,TBF);
 if(!getenv("NOLINES")){ if(!line_propagate(tbt)){ printf("INFEASIBLE (lines)\n"); return 0; }
   int fw=0,fb=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++){ fw+=lpf[r][c]==1&&!fixedc[r][c]; fb+=lpf[r][c]==2&&!capm[r][c]; } fprintf(stderr,"lines: %d forced white, %d forced black\n",fw,fb);
   if(getenv("LINEONLY")){ printf("LINESOK\n"); return 0; } }
 for(int rs=0;rs<restarts;rs++){ memset(val,-1,sizeof val); memset(colLen,0,sizeof colLen); freeBlacks=0; nodes2=0;
   int res=dfs(0,0); if(res==1) return 0; if(res==0){ printf("INFEASIBLE\n"); return 0; } if(rs%20==0) fprintf(stderr,"restart %d patterns %ld dead %ld acok %ld\n",rs,patterns,deadpat,acok); continue; fprintf(stderr,"restart %d: %s nodes %ld patterns %ld acok %ld\n",rs,res<0?"limit":"exhausted",nodes2,patterns,acok); }
 return 0; }
