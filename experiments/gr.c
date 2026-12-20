#include "cw_common.h"
#include <time.h>
Cand cs[20000];
int main(int argc,char**argv){
 long tries=atol(argv[1]); int best=0; srand(atoi(argv[2]));
 for(long t=0;t<tries;t++){
  memset(g,0,sizeof g);
  int ord[18]; for(int i=0;i<NG;i++)ord[i]=i;
  for(int i=NG-1;i>0;i--){int j=rand()%(i+1);int tmp=ord[i];ord[i]=ord[j];ord[j]=tmp;}
  int used[18]={0},wsel[18],cnt=0; int first=1;
  for(int pass=0;pass<3;pass++) for(int k=0;k<NG;k++){int gi=ord[k]; if(used[gi])continue;
   int n=0;
   if(first){ int L=strlen(M[gi][0]); cs[0].w=0;cs[0].r=rand()%N;cs[0].c=rand()%(N-L+1);cs[0].d=0; if(rand()%2){cs[0].d=1;int tmp=cs[0].r;cs[0].r=cs[0].c;cs[0].c=tmp;} n=1; first=0;}
   else n=gen(M[gi],cs,0);
   if(!n) continue;
   // pick: weight by crossings, pref
   int bi=0,bs=-1e9; for(int i=0;i<n;i++){int sc=cs[i].x*6-cs[i].w*2+rand()%8; if(sc>bs){bs=sc;bi=i;}}
   put(M[gi][cs[bi].w],cs[bi].r,cs[bi].c,cs[bi].d); used[gi]=1; wsel[gi]=cs[bi].w; cnt++;
  }
  if(cnt>best || cnt==NG){ best=cnt;
   printf("try %ld count %d\n",t,cnt);
   for(int i=0;i<NG;i++) printf("%s:%s ",M[i][0],used[i]?M[i][wsel[i]]:"MISSING"); printf("\n");
   for(int r=0;r<N;r++){for(int c=0;c<N;c++) printf("%c ",g[r][c]?g[r][c]-32:'.'); printf("\n");} fflush(stdout);
   if(cnt==NG) break;
  }
 }
}
