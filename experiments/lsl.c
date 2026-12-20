#include "cw_common.h"
Cand cs[20000];
int U[18],W[18],R[18],C[18],D[18];
void rebuild(){memset(g,0,sizeof g);for(int i=0;i<NG;i++)if(U[i])put(M[i][W[i]],R[i],C[i],D[i]);}
int count(){int n=0;for(int i=0;i<NG;i++)n+=U[i];return n;}
int connected(){ // BFS over letters
 int seen[N][N]={0},q[N*N][2],h=0,t=0,tot=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++)if(g[r][c]){tot++; if(!t){q[t][0]=r;q[t][1]=c;t++;seen[r][c]=1;}}
 while(h<t){int r=q[h][0],c=q[h][1];h++;int dd[4][2]={{0,1},{1,0},{0,-1},{-1,0}};
  for(int k=0;k<4;k++){int a=r+dd[k][0],b=c+dd[k][1]; if(a>=0&&b>=0&&a<N&&b<N&&g[a][b]&&!seen[a][b]){seen[a][b]=1;q[t][0]=a;q[t][1]=b;t++;}}}
 return t==tot;
}
int score(){int s=0;for(int i=0;i<NG;i++)if(U[i])s+=100-W[i]*3;return s;}
Cand cs2[20000]; int bestLow=-1;
int tryLow(){ char sv[N][N]; memcpy(sv,g,sizeof g); int best=-1; char bg[N][N]; char names[9][32];
 for(int t=0;t<3000;t++){ memcpy(g,sv,sizeof g); int ord[9];for(int i=0;i<NL;i++)ord[i]=i;for(int i=NL-1;i>0;i--){int j=rand()%(i+1);int x=ord[i];ord[i]=ord[j];ord[j]=x;} int n=0;
  for(int k=0;k<NL;k++){int li=ord[k]; int m=gen(LOW[li],cs2,0); if(!m)continue; int bi=rand()%m; put(LOW[li][cs2[bi].w],cs2[bi].r,cs2[bi].c,cs2[bi].d); n++;}
  if(n>best){best=n;memcpy(bg,g,sizeof g);} }
 if(best>bestLow){bestLow=best; printf("LOWS %d\n",best); for(int r=0;r<N;r++){for(int c=0;c<N;c++) printf("%c ",bg[r][c]?bg[r][c]-32:'.'); printf("\n");} fflush(stdout);}
 memcpy(g,sv,sizeof g); return best;}
int main(int argc,char**argv){
 srand(atoi(argv[1])); long iters=atol(argv[2]);
 memset(U,0,sizeof U);
 // init: place first group at center
 U[0]=1;W[0]=0;R[0]=8;C[0]=0;D[0]=0; rebuild();
 int bestS=-1;
 for(long it=0;it<iters;it++){
  int sU[18],sW[18],sR[18],sC[18],sD[18]; memcpy(sU,U,sizeof U);memcpy(sW,W,sizeof W);memcpy(sR,R,sizeof R);memcpy(sC,C,sizeof C);memcpy(sD,D,sizeof D);
  int old=score();
  int k=1+rand()%3; for(int j=0;j<k;j++){int i=rand()%NG; if(count()>1) U[i]=0;}
  rebuild();
  int ord[18];for(int i=0;i<NG;i++)ord[i]=i; for(int i=NG-1;i>0;i--){int j=rand()%(i+1);int tmp=ord[i];ord[i]=ord[j];ord[j]=tmp;}
  for(int pass=0;pass<2;pass++)for(int kk=0;kk<NG;kk++){int gi=ord[kk]; if(U[gi])continue; int n=gen(M[gi],cs,0); if(!n)continue;
   int bi=0,bs=-1e9; for(int i=0;i<n;i++){int sc=cs[i].x*6-cs[i].w*3+rand()%10; if(sc>bs){bs=sc;bi=i;}}
   U[gi]=1;W[gi]=cs[bi].w;R[gi]=cs[bi].r;C[gi]=cs[bi].c;D[gi]=cs[bi].d; put(M[gi][W[gi]],R[gi],C[gi],D[gi]);}
  int ns=score(); if(count()==18 && connected() && rand()%20==0) tryLow();
  if(ns<old-(rand()%100<2?100:0) || !connected()){memcpy(U,sU,sizeof U);memcpy(W,sW,sizeof W);memcpy(R,sR,sizeof R);memcpy(C,sC,sizeof C);memcpy(D,sD,sizeof D);rebuild();continue;}
  if(0){bestS=ns; printf("it %ld count %d score %d\n",it,count(),ns);
   for(int i=0;i<NG;i++) printf("%s %d %d %c\n",U[i]?M[i][W[i]]:"MISSING",R[i],C[i],"AD"[D[i]]);
   for(int r=0;r<N;r++){for(int c=0;c<N;c++) printf("%c ",g[r][c]?g[r][c]-32:'.'); printf("\n");} fflush(stdout);}
 }
}
