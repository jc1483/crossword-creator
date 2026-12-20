#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <math.h>
#ifndef DICTF
#define DICTF "xw4.txt"
#endif
#ifndef MAXUNC
#define MAXUNC 0
#endif
#ifndef TARGET
#define TARGET 29
#endif
#ifndef N
#define N 19
#endif
#define MAXW 400000
char *W[MAXW]; int nw=0;
int lwn[N+1]; int *lw[N+1]; uint64_t *bits[N+1][N][26]; int nbk[N+1];
char fixedc[N][N]; char cap[N][N]; char blk[N][N]; char g[N][N];
typedef struct{char w[24];int r,c,d;}E; E th[60]; int nth=0;
int pdom(int L,const char*p,uint64_t*out){int nb=nbk[L];int first=1; if(L>N||lwn[L]==0){out[0]=0;return 0;}
 for(int i=0;i<L;i++) if(p[i]){uint64_t*b=bits[L][i][p[i]-'a']; if(first){memcpy(out,b,8*nb);first=0;} else for(int k=0;k<nb;k++) out[k]&=b[k];}
 if(first){for(int k=0;k<nb;k++) out[k]=~0ULL; if(lwn[L]%64) out[nb-1]=(1ULL<<(lwn[L]%64))-1;}
 int n=0; for(int k=0;k<nb;k++) n+=__builtin_popcountll(out[k]); return n;}
typedef struct{int r,c,d,L;int cells[N][2];int w;}Slot; Slot sl[2*N*N]; int ns; int slotAt[N][N][2];
int usedw[MAXW]; long nodes,limit; int maxA,nA; char bestg[N][N]; int solved;
uint64_t tmpb[8000];
int crossok(Slot*s){char p[N]; for(int i=0;i<s->L;i++){int o=slotAt[s->cells[i][0]][s->cells[i][1]][1-s->d]; if(o<0||sl[o].w>=0) continue; for(int j=0;j<sl[o].L;j++) p[j]=g[sl[o].cells[j][0]][sl[o].cells[j][1]]; if(pdom(sl[o].L,p,tmpb)==0) return 0;} return 1;}
int dfs(){
 if(++nodes>limit) return -1;
 if(nA>maxA) maxA=nA;
 int best=-1,bc=1<<30; char p[N];
 for(int j=0;j<ns;j++){ if(sl[j].w>=0) continue; for(int i=0;i<sl[j].L;i++) p[i]=g[sl[j].cells[i][0]][sl[j].cells[i][1]]; int c=pdom(sl[j].L,p,tmpb); if(c<bc){bc=c;best=j;} if(!bc) return 0;}
 if(best<0){solved=1; memcpy(bestg,g,sizeof g); return 1;}
 Slot*s=&sl[best]; int L=s->L; for(int i=0;i<L;i++) p[i]=g[s->cells[i][0]][s->cells[i][1]];
 static uint64_t loc[64][8000]; int dep=nA; if(dep>=64) dep=63; pdom(L,p,loc[dep]);
 int cand[BR*4]; int nc=0,seen=0; int nb=nbk[L];
 for(int k=0;k<nb;k++){uint64_t x=loc[dep][k]; while(x){int b=__builtin_ctzll(x); x&=x-1; int w=lw[L][k*64+b]; if(usedw[w]) continue; seen++; if(nc<BR*4) cand[nc++]=w; else {int r=rand()%seen; if(r<BR*4) cand[r]=w;}}}
 for(int i=nc-1;i>0;i--){int j=rand()%(i+1);int t=cand[i];cand[i]=cand[j];cand[j]=t;}
 int tried=0;
 for(int i=0;i<nc&&tried<BR;i++){ int w=cand[i]; char sv[N]; for(int q=0;q<L;q++){sv[q]=g[s->cells[q][0]][s->cells[q][1]]; g[s->cells[q][0]][s->cells[q][1]]=W[w][q];}
   if(crossok(s)){ tried++; s->w=w; usedw[w]=1; nA++; int r=dfs(); if(r) return r; nA--; usedw[w]=0; s->w=-1; }
   for(int q=0;q<L;q++) g[s->cells[q][0]][s->cells[q][1]]=sv[q]; }
 return 0;}
int isthrun(int r,int c,int d,int L){for(int i=0;i<nth;i++) if(th[i].d==d&&th[i].r==r&&th[i].c==c&&(int)strlen(th[i].w)==L) return 1; return 0;}
int lookupw(const char*s,int L){ for(int k=0;k<lwn[L];k++) if(!strcmp(W[lw[L][k]],s)) return lw[L][k]; return -1;}
double evalp(){ solved=0;
 ns=0; memset(slotAt,-1,sizeof slotAt); int badfixed=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) g[r][c]=blk[r][c]?'#':(fixedc[r][c]?fixedc[r][c]:0);
 memset(usedw,0,sizeof(int)*nw);
 for(int d=0;d<2;d++)for(int a=0;a<N;a++){int b=0;while(b<N){int r=d?b:a,c=d?a:b; if(blk[r][c]){b++;continue;} int s=b,free_=0; while(b<N&&!blk[d?b:a][d?a:b]){ if(!fixedc[d?b:a][d?a:b]) free_=1; b++;} int L=b-s; if(L<2) continue; int sr=d?s:a,sc=d?a:s;
  if(isthrun(sr,sc,d,L)) continue;
  if(!free_){ char w[24]; for(int i=0;i<L;i++) w[i]=g[sr+d*i][sc+(1-d)*i]; w[L]=0; int id=lookupw(w,L); if(id<0) badfixed++; else usedw[id]=1; continue;}
  if(L>N){badfixed++;continue;}
  Slot*S=&sl[ns]; S->r=sr;S->c=sc;S->d=d;S->L=L;S->w=-1; for(int i=0;i<L;i++){S->cells[i][0]=sr+d*i;S->cells[i][1]=sc+(1-d)*i; slotAt[S->cells[i][0]][S->cells[i][1]][d]=ns;} ns++; }}
 if(badfixed) return 1000+badfixed*50;
 // root dead slots + cell mask conflicts
 int dead=0; char p[N]; static int msk[N][N][2]; for(int r=0;r<N;r++)for(int c=0;c<N;c++)msk[r][c][0]=msk[r][c][1]=0x3ffffff;
 for(int j=0;j<ns;j++){ for(int i=0;i<sl[j].L;i++) p[i]=g[sl[j].cells[i][0]][sl[j].cells[i][1]]; int n=pdom(sl[j].L,p,tmpb); if(!n){dead++;continue;}
   int L=sl[j].L; int m[N]; memset(m,0,sizeof m); int nb=nbk[L]; int cnt=0;
   for(int k=0;k<nb&&cnt<3000;k++){uint64_t x=tmpb[k]; while(x){int b=__builtin_ctzll(x); x&=x-1; const char*w=W[lw[L][k*64+b]]; for(int i=0;i<L;i++) m[i]|=1<<(w[i]-'a'); cnt++;}}
   for(int i=0;i<L;i++) msk[sl[j].cells[i][0]][sl[j].cells[i][1]][sl[j].d]=m[i]; }
 int dc=0,unc=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!blk[r][c]){
   if(!fixedc[r][c]&&!(msk[r][c][0]&msk[r][c][1])) dc++;
   int ha=(c>0&&!blk[r][c-1])||(c<N-1&&!blk[r][c+1]); int va=(r>0&&!blk[r-1][c])||(r<N-1&&!blk[r+1][c]);
   if(!ha) unc++; if(!va) unc++; }
 if(unc>MAXUNC) dc+=unc-MAXUNC;
 if(dead||dc) return 100+dead*10+dc*5;
 nodes=0; maxA=0; nA=0; solved=0; dfs();
 return solved?0:(ns-maxA)+0.0;
}

int isfreecell(int r,int c){ return r>=0&&c>=0&&r<N&&c<N&&!cap[r][c]&&!fixedc[r][c]; }
void repair(){
 for(int round=0;round<20;round++){
  double base=evalp(); if(solved){fprintf(stderr,"repair solved\n");return;}
  if(base<100) return;
  // collect problem cells
  int pr[64],pc[64],np=0;
  for(int r=0;r<N&&np<64;r++)for(int c=0;c<N&&np<64;c++) if(!blk[r][c]){int ha=(c>0&&!blk[r][c-1])||(c<N-1&&!blk[r][c+1]); int va=(r>0&&!blk[r-1][c])||(r<N-1&&!blk[r+1][c]); if(!ha||!va){pr[np]=r;pc[np]=c;np++;}}
  if(!np){ // dead slots/cells: use mask-dead cells
    for(int r=0;r<N&&np<64;r++)for(int c=0;c<N&&np<64;c++) if(!blk[r][c]&&!fixedc[r][c]){pr[np]=r;pc[np]=c;np++;} }
  double best=base; int bi=-1,bj=-1,bk=-1; int cand[2][100],nc=0;
  int cr[100],cc[100];
  for(int p=0;p<np;p++) for(int dr=-2;dr<=2;dr++)for(int dc=-2;dc<=2;dc++){int r=pr[p]+dr,c=pc[p]+dc; if(!isfreecell(r,c)) continue; int dup=0; for(int q=0;q<nc;q++) if(cr[q]==r&&cc[q]==c) dup=1; if(!dup&&nc<100){cr[nc]=r;cc[nc]=c;nc++;}}
  for(int i=0;i<nc;i++){ blk[cr[i]][cc[i]]^=1; double v=evalp(); if(solved){fprintf(stderr,"repair solved\n");return;} if(v<best){best=v;bi=i;bj=-1;bk=-1;}
   for(int j=i+1;j<nc;j++){ blk[cr[j]][cc[j]]^=1; double v2=evalp(); if(solved){fprintf(stderr,"repair solved\n");return;} if(v2<best){best=v2;bi=i;bj=j;bk=-1;}
     for(int k=j+1;k<nc&&k<j+12;k++){ blk[cr[k]][cc[k]]^=1; double v3=evalp(); if(solved){fprintf(stderr,"repair solved\n");return;} if(v3<best){best=v3;bi=i;bj=j;bk=k;} blk[cr[k]][cc[k]]^=1; }
     blk[cr[j]][cc[j]]^=1; }
   blk[cr[i]][cc[i]]^=1; }
  fprintf(stderr,"repair round %d: %.1f -> %.1f (cands %d)\n",round,base,best,nc);
  if(bi<0) return;
  blk[cr[bi]][cc[bi]]^=1; if(bj>=0) blk[cr[bj]][cc[bj]]^=1; if(bk>=0) blk[cr[bk]][cc[bk]]^=1;
 }
}
int main(int argc,char**argv){
 int seed=atoi(argv[1]); int B=atoi(argv[2]); long its=atol(argv[3]); limit=atol(argv[4]); double T0=atof(argv[7]);
 srand(seed); char b[64];
 FILE*f=fopen(DICTF,"r"); while(fscanf(f,"%63s",b)==1){int L=strlen(b); if(L>=2&&L<=N) W[nw++]=strdup(b);} fclose(f);
 for(int i=0;i<nw;i++) lwn[strlen(W[i])]++;
 for(int L=2;L<=N;L++){lw[L]=malloc(sizeof(int)*(lwn[L]+1)); nbk[L]=(lwn[L]+63)/64; if(!nbk[L])nbk[L]=1; for(int i=0;i<L;i++)for(int c=0;c<26;c++) bits[L][i][c]=calloc(nbk[L]+1,8); lwn[L]=0;}
 for(int i=0;i<nw;i++){int L=strlen(W[i]); int k=lwn[L]++; lw[L][k]=i; for(int j=0;j<L;j++) bits[L][j][W[i][j]-'a'][k/64]|=1ULL<<(k%64);}
 f=fopen(argv[5],"r"); for(int r=0;r<N;r++)for(int c=0;c<N;c++){if(fscanf(f,"%63s",b)!=1)return 1; fixedc[r][c]=b[0]=='.'?0:b[0]+32;} fclose(f);
 f=fopen(argv[6],"r"); while(fscanf(f,"%s %d %d %d",th[nth].w,&th[nth].r,&th[nth].c,&th[nth].d)==4) nth++; fclose(f);
 for(int i=0;i<nth;i++){E*e=&th[i];int L=strlen(e->w),dr=e->d,dc=1-e->d; int a=e->r-dr,bb=e->c-dc; if(a>=0&&bb>=0)cap[a][bb]=1; a=e->r+dr*L;bb=e->c+dc*L; if(a<N&&bb<N)cap[a][bb]=1;}
 int fr[N*N][2],nf=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++){blk[r][c]=cap[r][c]; if(!cap[r][c]&&!fixedc[r][c]){fr[nf][0]=r;fr[nf][1]=c;nf++;}}
 if(argc>8){ FILE*h=fopen(argv[8],"r"); B=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++){ if(fscanf(h,"%63s",b)!=1) return 1; if(b[0]=='.'&&!cap[r][c]){blk[r][c]=1;B++;} } fclose(h);
   int i2; do{i2=rand()%nf;}while(!blk[fr[i2][0]][fr[i2][1]]); blk[fr[i2][0]][fr[i2][1]]=0; B--; fprintf(stderr,"resume B=%d\n",B); }
 else for(int k=0;k<B;k++){int i;do{i=rand()%nf;}while(blk[fr[i][0]][fr[i][1]]); blk[fr[i][0]][fr[i][1]]=1;}
 double cur=evalp(),best=1e9; static char bestblk[N][N]; memcpy(bestblk,blk,sizeof blk);
 for(long it=0;it<its;it++){
  double T=T0*(1-(double)it/its)+0.05;
  int i,j; do{i=rand()%nf;}while(!blk[fr[i][0]][fr[i][1]]); do{j=rand()%nf;}while(blk[fr[j][0]][fr[j][1]]);
  blk[fr[i][0]][fr[i][1]]=0; blk[fr[j][0]][fr[j][1]]=1;
  double nc=evalp();
  if(solved){ int L=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) L+=!blk[r][c];
    printf("SOLVED it %ld blacks %d letters %d/%d (%.1f%%)\n",it,B,L,N*N,100.0*L/(N*N));
    for(int r=0;r<N;r++){for(int c=0;c<N;c++)printf("%c ",blk[r][c]?'.':bestg[r][c]-32);printf("\n");} fflush(stdout);
    if(B<=TARGET) return 0;
    B--; int i2; do{i2=rand()%nf;}while(!blk[fr[i2][0]][fr[i2][1]]); blk[fr[i2][0]][fr[i2][1]]=0; cur=evalp(); best=1e9; continue;}
  if(nc<=cur||exp((cur-nc)/T)>(double)rand()/RAND_MAX){cur=nc; if(cur<best){best=cur; memcpy(bestblk,blk,sizeof blk); fprintf(stderr,"it %ld best %.1f slots %d\n",it,best,ns);}}
  else {blk[fr[i][0]][fr[i][1]]=1; blk[fr[j][0]][fr[j][1]]=0;}
 }
 memcpy(blk,bestblk,sizeof blk); repair(); evalp();
 if(solved){ int L=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) L+=!blk[r][c]; printf("SOLVED repair letters %d/%d (%.1f%%)\n",L,N*N,100.0*L/(N*N)); for(int r=0;r<N;r++){for(int c=0;c<N;c++)printf("%c ",blk[r][c]?'.':bestg[r][c]-32);printf("\n");} return 0; }
 printf("none best %.1f\n",best);
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!blk[r][c]){ int ha=(c>0&&!blk[r][c-1])||(c<N-1&&!blk[r][c+1]); int va=(r>0&&!blk[r-1][c])||(r<N-1&&!blk[r+1][c]); if(!ha||!va) printf("UNCHECKED %d %d %c\n",r,c,fixedc[r][c]?fixedc[r][c]:'?'); }
 { char p[N]; for(int j=0;j<ns;j++){ for(int i=0;i<sl[j].L;i++) p[i]=g[sl[j].cells[i][0]][sl[j].cells[i][1]]; if(pdom(sl[j].L,p,tmpb)==0){ printf("DEADSLOT %d %d %c ",sl[j].r,sl[j].c,"AD"[sl[j].d]); for(int i=0;i<sl[j].L;i++) putchar(p[i]?p[i]:'?'); printf("\n");} } }
 for(int r=0;r<N;r++){for(int c=0;c<N;c++)printf("%c ",blk[r][c]?'.':(fixedc[r][c]?fixedc[r][c]-32:'_'));printf("\n");}
}
