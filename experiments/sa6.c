#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#define N 17
#define KC 25
char fixedc[N][N]; char g[N][N]; // 0=black
typedef struct{char w[20];int r,c,d;}E; E th[40]; int nth=0;
char *dict[80000]; int nd=0; int bylen[20][12000]; int nbl[20];
int cmpstr(const void*a,const void*b){return strcmp(*(char**)a,*(char**)b);}
int indict(const char*s){const char*k=s;return bsearch(&k,dict,nd,sizeof(char*),cmpstr)!=NULL;}
int BUD;
int nfreeBlack(){int n=0;for(int r=0;r<N;r++)for(int c=0;c<N;c++)if(!fixedc[r][c]&&!g[r][c])n++;return n;}
int cost(int verbose){
 int bad=0; char seen[400][20]; int ns=0;
 for(int d=0;d<2;d++)for(int a=0;a<N;a++){int b=0;while(b<N){int r=d?b:a,c=d?a:b; if(!g[r][c]){b++;continue;} int s=b; char run[N+1];int n=0; while(b<N&&g[d?b:a][d?a:b]){run[n++]=g[d?b:a][d?a:b];b++;} run[n]=0;
  if(n<2) continue;
  int sr=d?s:a,sc=d?a:s,isth=0;
  for(int i=0;i<nth;i++) if(th[i].d==d&&th[i].r==sr&&th[i].c==sc&&!strcmp(th[i].w,run)) isth=1;
  if(isth) continue;
  if(!indict(run)){bad+=4+n; if(verbose) printf("BAD %s\n",run); continue;}
  for(int i=0;i<ns;i++) if(!strcmp(seen[i],run)){bad+=4;break;}
  strcpy(seen[ns++],run);
 }}
 int ob=nfreeBlack()-BUD; if(ob>0) bad+=ob*6;
 return bad;}
int main(int argc,char**argv){
 srand(atoi(argv[1])); long iters=atol(argv[2]); BUD=atoi(argv[3]); double T0=atof(argv[6]);
 FILE*f=fopen(argv[4],"r"); char b[64]; for(int r=0;r<N;r++)for(int c=0;c<N;c++){if(fscanf(f,"%63s",b)!=1)return 1; fixedc[r][c]=b[0]=='.'?0:b[0]+32;} fclose(f);
 f=fopen(argv[5],"r"); while(fscanf(f,"%s %d %d %d",th[nth].w,&th[nth].r,&th[nth].c,&th[nth].d)==4) nth++; fclose(f);
 for(int i=0;i<nth;i++){E*e=&th[i];int L=strlen(e->w),dr=e->d,dc=1-e->d; int a=e->r-dr,bb=e->c-dc; if(a>=0&&bb>=0)fixedc[a][bb]='#'; a=e->r+dr*L;bb=e->c+dc*L; if(a<N&&bb<N)fixedc[a][bb]='#';}
 f=fopen("xw3.txt","r"); while(fscanf(f,"%63s",b)==1) dict[nd++]=strdup(b); fclose(f); qsort(dict,nd,sizeof(char*),cmpstr);
 for(int i=0;i<nd;i++){int L=strlen(dict[i]); if(L<20&&nbl[L]<12000) bylen[L][nbl[L]++]=i;}
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) g[r][c]=(fixedc[r][c]=='#')?0:fixedc[r][c]?fixedc[r][c]:0;
 int cur=cost(0),best=1<<30; char bestg[N][N];
 long it=0; while(it<iters){
  double T=T0*(1.0-(double)it/iters)+0.05;
  char sv[N][N]; memcpy(sv,g,sizeof g);
  int r=rand()%N,c=rand()%N; if(fixedc[r][c]) continue;
  int mv=rand()%10;
  if(mv==0){ g[r][c]= g[r][c]?0:'a'+rand()%26; }
  else { // word insertion through (r,c)
   int d=rand()%2, dr=d,dc=1-d; int L=2+rand()%7; int off=rand()%L; int sr=r-dr*off,sc=c-dc*off; int er=sr+dr*(L-1),ec=sc+dc*(L-1);
   if(sr<0||sc<0||er>=N||ec>=N) continue;
   int pr=sr-dr,pc=sc-dc,nr=er+dr,nc=ec+dc;
   if(pr>=0&&pc>=0&&fixedc[pr][pc]&&fixedc[pr][pc]!='#') continue;
   if(nr<N&&nc<N&&fixedc[nr][nc]&&fixedc[nr][nc]!='#') continue;
   char pat[20],cu[20]; int okp=1; for(int i=0;i<L;i++){char fc=fixedc[sr+dr*i][sc+dc*i]; if(fc=='#'){okp=0;break;} pat[i]=fc; cu[i]=g[sr+dr*i][sc+dc*i];}
   if(!okp) continue;
   int n=nbl[L]; if(!n) continue; int st=rand()%n; int bestc=1<<30; char bestG[N][N]; int tried=0;
   for(int k=0;k<n&&tried<KC;k++){const char*w=dict[bylen[L][(st+k)%n]]; int ok=1; for(int i=0;i<L;i++){ if(pat[i]&&pat[i]!=w[i]){ok=0;break;}} if(!ok)continue; tried++;
     memcpy(g,sv,sizeof g); for(int i=0;i<L;i++) g[sr+dr*i][sc+dc*i]=w[i]; if(pr>=0&&pc>=0) g[pr][pc]=0; if(nr<N&&nc<N) g[nr][nc]=0;
     int cc=cost(0)+rand()%3; if(cc<bestc){bestc=cc;memcpy(bestG,g,sizeof g);} }
   if(!tried){memcpy(g,sv,sizeof g);continue;}
   memcpy(g,bestG,sizeof g);
  }
  it++; int nc_=cost(0);
  if(nc_<=cur || exp((cur-nc_)/T)>(double)rand()/RAND_MAX){cur=nc_; if(cur<best){best=cur;memcpy(bestg,g,sizeof g); if(best<=0){printf("it %ld best %d\n",it,best);fflush(stdout);} if(best==0)break;}}
  else memcpy(g,sv,sizeof g);
 }
 memcpy(g,bestg,sizeof g);
 int L=0;for(int r=0;r<N;r++)for(int c=0;c<N;c++)L+=g[r][c]!=0;
 printf("FINAL cost %d letters %d (%.1f%%) freeblacks %d\n",best,L,100.0*L/(N*N),nfreeBlack());
 cost(1);
 for(int r=0;r<N;r++){for(int c=0;c<N;c++)printf("%c ",g[r][c]?g[r][c]-32:'.');printf("\n");}
}
