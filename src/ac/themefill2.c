#include "aclib.h"
#include <math.h>
#ifndef WT
#define WT 140
#endif
#ifndef SLACK
#define SLACK 2
#endif
// ---------- groups ----------
typedef struct{int must; int nw; int wl[24], wk[24]; char w[24][32];}Grp; Grp G[40]; int ng;
int widx(const char*w,int*L,int*k){ *L=strlen(w); if(*L>N||*L>MAXL) return 0; for(int i=0;i<lwn[*L];i++) if(!strcmp(W[lw[*L][i]],w)){*k=i;return 1;} return 0; }
// ---------- pattern ----------
char blk[MAXN][MAXN]; int TB; int useLow;
int runs_ok(){ for(int d=0;d<2;d++)for(int a=0;a<N;a++){int b=0; while(b<N){int r=d?b:a,c=d?a:b; if(blk[r][c]){b++;continue;} int s0=b; while(b<N&&!blk[d?b:a][d?a:b]) b++; if(b-s0<3) return 0;}} return 1; }
int nshort(){ int n=0; for(int d=0;d<2;d++)for(int a=0;a<N;a++){int b=0; while(b<N){int r=d?b:a,c=d?a:b; if(blk[r][c]){b++;continue;} int s0=b; while(b<N&&!blk[d?b:a][d?a:b]) b++; if(b-s0<3) n+=3-(b-s0);}} return n; }
int connected(){ static int seen[MAXN][MAXN]; memset(seen,0,sizeof seen); int q[MAXN*MAXN][2],h=0,t=0,tot=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!blk[r][c]){tot++; if(!t){q[t][0]=r;q[t][1]=c;t++;seen[r][c]=1;}}
 while(h<t){int r=q[h][0],c=q[h][1];h++; int dd[4][2]={{0,1},{1,0},{0,-1},{-1,0}}; for(int k=0;k<4;k++){int a=r+dd[k][0],b=c+dd[k][1]; if(a>=0&&b>=0&&a<N&&b<N&&!blk[a][b]&&!seen[a][b]){seen[a][b]=1;q[t][0]=a;q[t][1]=b;t++;}}}
 return t==tot; }
int rl[2*MAXN*MAXN], nrl;
void getlens(){ nrl=0; for(int d=0;d<2;d++)for(int a=0;a<N;a++){int b=0; while(b<N){int r=d?b:a,c=d?a:b; if(blk[r][c]){b++;continue;} int s0=b; while(b<N&&!blk[d?b:a][d?a:b]) b++; rl[nrl++]=b-s0;}} }
int matchto[2*MAXN*MAXN], seenv[2*MAXN*MAXN];
int canuse(int g,int L){ for(int i=0;i<G[g].nw;i++) if(G[g].wl[i]==L) return 1; return 0; }
int tryk(int g){ for(int j=0;j<nrl;j++){ if(seenv[j]||!canuse(g,rl[j])) continue; seenv[j]=1; if(matchto[j]<0||tryk(matchto[j])){matchto[j]=g;return 1;} } return 0; }
int unmatched(){ getlens(); for(int j=0;j<nrl;j++) matchto[j]=-1; int um=0; for(int rep=0;rep<SLACK;rep++) for(int g=0;g<ng;g++){ if(!G[g].must&&!useLow) continue; memset(seenv,0,sizeof(int)*nrl); if(!tryk(g)) um+=(G[g].must?3:1)*(rep==0?3:1); } return um; }
int nblacks(){int n=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) n+=blk[r][c]; return n;}
int longslots(){ getlens(); int n=0; for(int j=0;j<nrl;j++) if(rl[j]>12) n+=rl[j]-12; return n; }
double pcost(){ getlens(); int nw_=nrl; return nshort()*10.0 + (connected()?0:50) + unmatched()*8.0 + fabs(nblacks()-TB)*1.0 + longslots()*0.3 + (nw_<WT?(WT-nw_)*1.0:0); }
void gen_pattern(long iters){
 memset(blk,0,sizeof blk);
 for(int k=0;k<TB/2;k++){int r=rand()%N,c=rand()%N; blk[r][c]=blk[N-1-r][N-1-c]=1;}
 double cur=pcost();
 for(long it=0;it<iters;it++){ double T=3.0*(1-(double)it/iters)+0.05; int r=rand()%N,c=rand()%N; blk[r][c]^=1; if(r!=N-1-r||c!=N-1-c) blk[N-1-r][N-1-c]^=1;
  double nc=pcost(); if(nc<=cur||exp((cur-nc)/T)>(double)rand()/RAND_MAX) cur=nc; else { blk[r][c]^=1; if(r!=N-1-r||c!=N-1-c) blk[N-1-r][N-1-c]^=1; } }
}
// ---------- theme placement ----------
double FSEC=5; long fills=0; int placed[40], slotTaken[MAXS]; long pnodes, plimit; int placeBR;
int maxdepth=0, failg[40];
int place(){
 if(++pnodes>plimit) return -1;
 { int dpt=0; for(int g=0;g<ng;g++) dpt+=placed[g]>=0; if(dpt>maxdepth) maxdepth=dpt; }
 int bg=-1,bc=1<<30;
 int mustleft=0; for(int g=0;g<ng;g++) if(G[g].must&&placed[g]==-1) mustleft=1;
 for(int g=0;g<ng;g++){ if(placed[g]!=-1) continue; if(!G[g].must&&!useLow) continue; if(!G[g].must&&mustleft) continue; int n=0;
   for(int i=0;i<G[g].nw;i++){ int L=G[g].wl[i],k=G[g].wk[i]; if(L<0) continue; for(int s=0;s<ns;s++) if(!slotTaken[s]&&sl[s].L==L&&(dom[s][k/64]>>(k%64)&1)) n++; }
   if(n==0){ if(!G[g].must){ placed[g]=-2; int r=place(); placed[g]=-1; return r; } failg[g]++; return 0;} if(n<bc){bc=n;bg=g;} }
 if(bg<0){ fills++; int res=solve(FSEC); if(res==1) return 1; return 0; }
 // options
 int os[4000],ow[4000],no=0; for(int i=0;i<G[bg].nw&&no<4000;i++){ int L=G[bg].wl[i],k=G[bg].wk[i]; if(L<0) continue; for(int s=0;s<ns&&no<4000;s++) if(!slotTaken[s]&&sl[s].L==L&&(dom[s][k/64]>>(k%64)&1)){os[no]=s;ow[no]=i;no++;} }
 // shuffle then stable by word pref
 for(int i=no-1;i>0;i--){int j=rand()%(i+1); int t=os[i];os[i]=os[j];os[j]=t; t=ow[i];ow[i]=ow[j];ow[j]=t;}
 for(int i=0;i<no;i++)for(int j=i+1;j<no;j++) if(ow[j]<ow[i]){int t=os[i];os[i]=os[j];os[j]=t; t=ow[i];ow[i]=ow[j];ow[j]=t;}
 int lowcap=G[bg].must?placeBR:3; for(int o=0;o<no&&o<lowcap;o++){ int s=os[o],i=ow[o],L=G[bg].wl[i],k=G[bg].wk[i]; int mark=ntr; level++;
   save(s); int nb=nbk[L]; memset(dom[s],0,8*nb); dom[s][k/64]=1ULL<<(k%64); cnt[s]=1; int q[1]={s};
   if(propagate(q,1)){ placed[bg]=s*64+i; slotTaken[s]=1; int r=place(); if(r) return r; slotTaken[s]=0; placed[bg]=-1; }
   undo_to(mark); level++; }
 if(!G[bg].must){ placed[bg]=-2; int r=place(); placed[bg]=-1; return r; }
 return 0; }
int main(int argc,char**argv){
 // N groups dict TB patiters plimit placeBR fillsecs seed useLow rounds
 N=atoi(argv[1]); TB=atoi(argv[4]); long pit=atol(argv[5]); plimit=atol(argv[6]); placeBR=atoi(argv[7]); double fsec=atof(argv[8]); FSEC=fsec; srand(atoi(argv[9])); useLow=atoi(argv[10]); int rounds=atoi(argv[11]);
 load_dict(argv[3]);
 FILE*f=fopen(argv[2],"r"); char line[1024]; while(fgets(line,sizeof line,f)){ char*t=strtok(line," \n"); if(!t) continue; G[ng].must=!strcmp(t,"must"); G[ng].nw=0; while((t=strtok(NULL," \n"))){ strcpy(G[ng].w[G[ng].nw],t); int L,k; if(widx(t,&L,&k)){G[ng].wl[G[ng].nw]=L;G[ng].wk[G[ng].nw]=k;} else {G[ng].wl[G[ng].nw]=-1;} G[ng].nw++; } ng++; } fclose(f);
 for(int rd=0;rd<rounds;rd++){
  gen_pattern(pit); int um=unmatched(); int nbk_=nblacks();
  fprintf(stderr,"round %d pattern blacks %d (%.1f%% white) short %d conn %d unmatched %d\n",rd,nbk_,100.0*(N*N-nbk_)/(N*N),nshort(),connected(),um);
  if(useLow==9){ for(int r=0;r<N;r++){for(int c=0;c<N;c++) putchar(blk[r][c]?'#':'.'); putchar('\n');} getlens(); fprintf(stderr,"words %d\n",nrl); return 0; }
  if(nshort()||!connected()) continue; fprintf(stderr," (slack shortfall %d)\n",um);
  for(int r=0;r<N;r++)for(int c=0;c<N;c++) grid[r][c]=blk[r][c]?'#':'.';
  if(!setup_grid()){fprintf(stderr," setup fail\n");continue;}
  double ls; if(!root_ac(&ls)){fprintf(stderr," root AC fail\n"); continue;}
  for(int g=0;g<ng;g++) placed[g]=-1; memset(slotTaken,0,sizeof slotTaken); pnodes=0;
  int pr=place(); fprintf(stderr," placement %s nodes %ld maxdepth %d\n",pr==1?"OK":pr<0?"limit":"fail",pnodes,maxdepth); fprintf(stderr,"  deadends:"); for(int g=0;g<ng;g++) if(failg[g]) fprintf(stderr," %s:%d",G[g].w[0],failg[g]); fprintf(stderr,"\n"); memset(failg,0,sizeof failg); maxdepth=0;
  if(pr!=1) continue;
  { FILE*o=fopen("placed.txt","w"); static char gg[MAXN][MAXN]; for(int r=0;r<N;r++)for(int c=0;c<N;c++) gg[r][c]=blk[r][c]?'#':'.';
    for(int g=0;g<ng;g++) if(placed[g]>=0){int s=placed[g]/64,i=placed[g]%64; for(int j=0;j<sl[s].L;j++) gg[sl[s].cr[j]][sl[s].cc[j]]=G[g].w[i][j];}
    for(int r=0;r<N;r++){fwrite(gg[r],1,N,o);fputc('\n',o);} fclose(o); }
  int res=pr; fprintf(stderr," fill attempts %ld\n",fills); fills=0;
  if(res==1){ printf("SOLVED blacks %d white %.1f%%\n",nbk_,100.0*(N*N-nbk_)/(N*N)); print_solution(stdout);
    for(int g=0;g<ng;g++) if(placed[g]>=0){int s=placed[g]/64,i=placed[g]%64; printf("THEME %s %d %d %c\n",G[g].w[i],sl[s].r,sl[s].c,"AD"[sl[s].d]);}
    fflush(stdout); return 0; }
 }
 return 0; }
