#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#define N 17
char fixedc[N][N]; char blk[N][N]; // blk: 1 black
typedef struct{char w[20];int r,c,d;}E; E th[40]; int nth=0;
char *dict[400000]; int nd=0; int *bylen[20]; int nbl[20];
// pattern cache
#define HS (1<<20)
char *hk[HS]; int hv[HS]; int *hm[HS];
unsigned long hsh(const char*s){unsigned long h=1469598103934665603UL; while(*s){h^=(unsigned char)*s++; h*=1099511628211UL;} return h;}
int *curmask;
int countpat(const char*p){ unsigned long h=hsh(p)&(HS-1); while(hk[h]){ if(!strcmp(hk[h],p)){curmask=hm[h]; return hv[h];} h=(h+1)&(HS-1);} int L=strlen(p),n=0;
 int *m=calloc(L,sizeof(int));
 for(int k=0;k<nbl[L];k++){const char*w=dict[bylen[L][k]]; int ok=1; for(int i=0;i<L;i++) if(p[i]!='?'&&p[i]!=w[i]){ok=0;break;} if(ok){n++; for(int i=0;i<L;i++) m[i]|=1<<(w[i]-'a');}}
 hk[h]=strdup(p); hv[h]=n; hm[h]=m; curmask=m; return n;}
int cm[N][N][2];
int BUD;
double cost(int verbose){ double bad=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++){cm[r][c][0]=cm[r][c][1]=0x3ffffff;}
 for(int d=0;d<2;d++)for(int a=0;a<N;a++){int b=0;while(b<N){int r=d?b:a,c=d?a:b; if(blk[r][c]){b++;continue;} int s=b; char p[N+1];int n=0; int hasfree=0; while(b<N&&!blk[d?b:a][d?a:b]){char fc=fixedc[d?b:a][d?a:b]; p[n++]=fc?fc:'?'; if(!fc)hasfree=1; b++;} p[n]=0;
  if(n<2) continue; int sr=d?s:a,sc=d?a:s; int isth=0;
  for(int i=0;i<nth;i++) if(th[i].d==d&&th[i].r==sr&&th[i].c==sc&&(int)strlen(th[i].w)==n) isth=1;
  if(isth) continue;
  int m=countpat(p); for(int i=0;i<n;i++){int rr=d?s+i:a,cc=d?a:s+i; cm[rr][cc][d]=curmask[i];}
  if(m==0){bad+=1; if(verbose)printf("DEAD %s\n",p);} else if(hasfree && m<5) bad+=0.2*(5-m)/5.0;
 }}
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(!blk[r][c]&&!fixedc[r][c]){int x=cm[r][c][0]&cm[r][c][1]; if(!x){bad+=1; if(verbose)printf("DEADCELL %d %d\n",r,c);} else if(__builtin_popcount(x)<3) bad+=0.1;}
 return bad;}
int main(int argc,char**argv){
 srand(atoi(argv[1])); long iters=atol(argv[2]); BUD=atoi(argv[3]); double T0=atof(argv[6]);
 char b[64]; FILE*f=fopen(argv[4],"r"); for(int r=0;r<N;r++)for(int c=0;c<N;c++){if(fscanf(f,"%63s",b)!=1)return 1; fixedc[r][c]=b[0]=='.'?0:b[0]+32;} fclose(f);
 f=fopen(argv[5],"r"); while(fscanf(f,"%s %d %d %d",th[nth].w,&th[nth].r,&th[nth].c,&th[nth].d)==4) nth++; fclose(f);
 char capm[N][N]={{0}};
 for(int i=0;i<nth;i++){E*e=&th[i];int L=strlen(e->w),dr=e->d,dc=1-e->d; int a=e->r-dr,bb=e->c-dc; if(a>=0&&bb>=0)capm[a][bb]=1; a=e->r+dr*L;bb=e->c+dc*L; if(a<N&&bb<N)capm[a][bb]=1;}
 f=fopen("xw4.txt","r"); while(fscanf(f,"%63s",b)==1) dict[nd++]=strdup(b); fclose(f);
 for(int L=0;L<20;L++){bylen[L]=malloc(sizeof(int)*nd);nbl[L]=0;} for(int i=0;i<nd;i++){int L=strlen(dict[i]); if(L<20) bylen[L][nbl[L]++]=i;}
 int fr[400][2],nf=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++){ blk[r][c]=capm[r][c]?1:0; if(!fixedc[r][c]&&!capm[r][c]){fr[nf][0]=r;fr[nf][1]=c;nf++;} }
 // initial: random BUD blacks among free
 for(int k=0;k<BUD;k++){int i; do{i=rand()%nf;}while(blk[fr[i][0]][fr[i][1]]); blk[fr[i][0]][fr[i][1]]=1;}
 double cur=cost(0),best=1e9; char bb_[N][N];
 for(long it=0;it<iters;it++){ double T=T0*(1-(double)it/iters)+0.01;
  int i,j; do{i=rand()%nf;}while(!blk[fr[i][0]][fr[i][1]]); do{j=rand()%nf;}while(blk[fr[j][0]][fr[j][1]]);
  blk[fr[i][0]][fr[i][1]]=0; blk[fr[j][0]][fr[j][1]]=1;
  double nc=cost(0);
  if(nc<=cur||exp((cur-nc)/T)>(double)rand()/RAND_MAX){cur=nc; if(cur<best){best=cur;memcpy(bb_,blk,sizeof blk);}}
  else {blk[fr[i][0]][fr[i][1]]=1; blk[fr[j][0]][fr[j][1]]=0;}
 }
 memcpy(blk,bb_,sizeof blk); printf("BEST %.2f\n",best); cost(1);
 for(int r=0;r<N;r++){for(int c=0;c<N;c++)printf("%c ",blk[r][c]?'.':(fixedc[r][c]?fixedc[r][c]-32:'X'));printf("\n");}
}
