#include <unistd.h>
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
 return nd+strict_excess(dead)+long_excess(); }   // strict_excess replaces budget_excess (it counts forced-weak slots too)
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
char *hk[HS]; int *hm[HS];
unsigned long hsh(const char*s){unsigned long h=1469598103934665603UL; while(*s){h^=(unsigned char)*s++; h*=1099511628211UL;} return h;}
uint64_t tb[4096];
int *patmask(const char*p){ unsigned long h=hsh(p)&(HS-1); while(hk[h]){ if(!strcmp(hk[h],p)) return hm[h]; h=(h+1)&(HS-1);} int L=strlen(p),nb=nbk[L];
 int *m=calloc(L+1,sizeof(int));
 if(L>MAXL||!lwn[L]){ hk[h]=strdup(p); hm[h]=m; return m; }
 for(int k=0;k<nb;k++) tb[k]=~0ULL; if(lwn[L]%64) tb[nb-1]=(1ULL<<(lwn[L]%64))-1;
 for(int i=0;i<L;i++) if(p[i]!='?') for(int k=0;k<nb;k++) tb[k]&=bits[L][i][p[i]-'a'][k];
 for(int i=0;i<L;i++) for(int l=0;l<26;l++){ uint64_t*b=bits[L][i][l]; for(int k=0;k<nb;k++) if(tb[k]&b[k]){m[i]|=1<<l;break;} }
 hk[h]=strdup(p); hm[h]=m; return m; }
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
void dumpbest(){
 memcpy(blk,bestblk,sizeof blk); printf("BESTSTATE struct %d conn %d words %d\n",structural(),connected(),nwords());
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!blk[r][c]) for(int d=0;d<2;d++){ int dr=d,dc=1-d,a=0,b=0,rr=r-dr,cc=c-dc; while(rr>=0&&cc>=0&&!blk[rr][cc]){a++;rr-=dr;cc-=dc;} rr=r+dr;cc=c+dc; while(rr<N&&cc<N&&!blk[rr][cc]){b++;rr+=dr;cc+=dc;} if(a+b+1<3) printf("VIOL %d %d %c len %d fixed %c\n",r,c,"AD"[d],a+b+1,fixedc[r][c]?fixedc[r][c]:'-'); }
 for(int r=0;r<N;r++){for(int c=0;c<N;c++) printf("%c ",blk[r][c]?'.':(fixedc[r][c]?fixedc[r][c]-32:'_')); printf("\n");}

 fflush(stdout); }
void onterm(int sig){ dumpbest(); _exit(0); }
int main(int argc,char**argv){
 // pateval LAYOUTg THEME DICT PATTERN : prints struct dead wipeouts for a black-square pattern
 FILE*f=fopen(argv[1],"r"); char b[64]; char tok[MAXN*MAXN]; int nt=0; while(fscanf(f,"%63s",b)==1){ if(nt>=MAXN*MAXN){ printf("RESULT error grid larger than %dx%d\n",MAXN,MAXN); return 3; } tok[nt++]=b[0]; } fclose(f); N=(int)(sqrt(nt)+0.5); if(N<3||N*N!=nt){ printf("RESULT error the grid file is not square (%d squares)\n",nt); return 3; }
 for(int r=0;r<N;r++)for(int c=0;c<N;c++){char ch=tok[r*N+c]; fixedc[r][c]=(ch=='.'||ch=='_')?0:(ch>='A'&&ch<='Z'?ch+32:ch);}
 f=fopen(argv[2],"r"); char w[64]; int R,C,D; while(fscanf(f,"%63s %d %d %d",w,&R,&C,&D)==4){ int L=strlen(w),dr=D,dc=1-D; int a=R-dr,bb=C-dc; if(a>=0&&bb>=0) capm[a][bb]=1; a=R+dr*L; bb=C+dc*L; if(a<N&&bb<N) capm[a][bb]=1; } fclose(f);
 load_dict(argv[3]);
 f=fopen(argv[4],"r"); for(int r=0;r<N;r++)for(int c=0;c<N;c++){ if(fscanf(f,"%63s",b)!=1){printf("bad pattern\n");return 1;} blk[r][c]=(b[0]=='#'||b[0]=='.')&&!fixedc[r][c]; if(capm[r][c]) blk[r][c]=1; } fclose(f);
 int st=structural(), cn=connected(), d=deadcells(); int wipe=-1;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) grid[r][c]=blk[r][c]?'#':(fixedc[r][c]?fixedc[r][c]:'.');
 if(setup_grid()) wipe=ac_deadcount(); else wipe=999;
 int L=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) L+=!blk[r][c];
 printf("struct %d conn %d dead %d wipeouts %d white %d\n",st,cn,d,wipe,L);
 if(getenv("WIPES")&&wipe<999){ for(int s=0;s<ns;s++) if(cnt[s]==0) printf("WIPE %d %d %d %d\n",sl[s].r,sl[s].c,sl[s].d,sl[s].L); for(int s=0;s<ns;s++) if(cnt[s]>0&&is_long(s)) printf("LONG %d %d %d %d\n",sl[s].r,sl[s].c,sl[s].d,sl[s].L); }
 return 0; }
