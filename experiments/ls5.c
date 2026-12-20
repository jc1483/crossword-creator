#include "cw_common.h"
const char** G[27]; int NT=27;
Cand cs[20000];
int U[27],W[27],R[27],C[27],D[27];
void rebuild(){memset(g,0,sizeof g);for(int i=0;i<NT;i++)if(U[i])put(G[i][W[i]],R[i],C[i],D[i]);}
int count(){int n=0;for(int i=0;i<NG;i++)n+=U[i];return n;}
int connected(){ // BFS over letters
 int seen[N][N]={0},q[N*N][2],h=0,t=0,tot=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++)if(g[r][c]){tot++; if(!t){q[t][0]=r;q[t][1]=c;t++;seen[r][c]=1;}}
 while(h<t){int r=q[h][0],c=q[h][1];h++;int dd[4][2]={{0,1},{1,0},{0,-1},{-1,0}};
  for(int k=0;k<4;k++){int a=r+dd[k][0],b=c+dd[k][1]; if(a>=0&&b>=0&&a<N&&b<N&&g[a][b]&&!seen[a][b]){seen[a][b]=1;q[t][0]=a;q[t][1]=b;t++;}}}
 return t==tot;
}
int score(){int s=0;for(int i=0;i<NT;i++)if(U[i])s+=(i<NG?1000:100)-W[i]*3;return s;}
int main(int argc,char**argv){
 for(int i=0;i<NG;i++)G[i]=M[i]; for(int i=0;i<NL;i++)G[NG+i]=LOW[i];
 srand(atoi(argv[1])); long iters=atol(argv[2]);
 memset(U,0,sizeof U);
 // init: place first group at center

 {const char* P[18]={"stocking","bluestripes","goldhexes","solidgold","blueferns","optics","exit","dandelion","stitchery","stickers","carve","headset","gemart","tufting","sakura","greenhouse","booknook","halara"};
 int PR[18]={4,0,9,0,6,9,9,2,3,14,10,6,11,4,9,0,6,14},PC[18]={2,1,6,5,0,7,0,0,11,0,5,9,2,8,14,13,0,9},PD[18]={1,0,0,1,1,1,0,0,1,0,1,1,0,0,1,1,0,0};
 for(int i=0;i<18;i++){U[i]=1;R[i]=PR[i];C[i]=PC[i];D[i]=PD[i];for(int w=0;G[i][w];w++)if(!strcmp(G[i][w],P[i]))W[i]=w;} rebuild();}

 int bestS=-1;
 for(long it=0;it<iters;it++){
  int sU[27],sW[27],sR[27],sC[27],sD[27]; memcpy(sU,U,sizeof U);memcpy(sW,W,sizeof W);memcpy(sR,R,sizeof R);memcpy(sC,C,sizeof C);memcpy(sD,D,sizeof D);
  int old=score();
  int k=1+rand()%4; for(int j=0;j<k;j++){int i=rand()%NT; if(count()>1) U[i]=0;}
  rebuild();
  int ord[27];for(int i=0;i<NT;i++)ord[i]=i; for(int i=NT-1;i>0;i--){int j=rand()%(i+1);int tmp=ord[i];ord[i]=ord[j];ord[j]=tmp;}
  for(int pass=0;pass<2;pass++)for(int kk=0;kk<NT;kk++){int gi=ord[kk]; if(U[gi])continue; int n=gen(G[gi],cs,0); if(!n)continue;
   int bi=0,bs=-1e9; for(int i=0;i<n;i++){int sc=cs[i].x*6-cs[i].w*3+rand()%10+(gi<NG?0:-0); if(sc>bs){bs=sc;bi=i;}}
   U[gi]=1;W[gi]=cs[bi].w;R[gi]=cs[bi].r;C[gi]=cs[bi].c;D[gi]=cs[bi].d; put(G[gi][W[gi]],R[gi],C[gi],D[gi]);}
  int ns=score();
  int rr=rand()%1000; int tol= rr<60?100: rr<300?9:0; if(ns<old-tol || count()<18 || !connected()){memcpy(U,sU,sizeof U);memcpy(W,sW,sizeof W);memcpy(R,sR,sizeof R);memcpy(C,sC,sizeof C);memcpy(D,sD,sizeof D);rebuild();continue;}
  if(it%200000==0) fprintf(stderr,"it %ld cur %d cnt %d\n",it,ns,count());
  if(ns>bestS){bestS=ns; printf("it %ld count %d score %d\n",it,count(),ns);
   for(int i=0;i<NT;i++) printf("%s %d %d %c\n",U[i]?G[i][W[i]]:"MISSING",R[i],C[i],"AD"[D[i]]);
   for(int r=0;r<N;r++){for(int c=0;c<N;c++) printf("%c ",g[r][c]?g[r][c]-32:'.'); printf("\n");} fflush(stdout);}
 }
}
