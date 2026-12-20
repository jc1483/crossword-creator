#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define N 17
char g[N][N]; char th[N][N];
char *dict[120000]; int nd=0;
int cmpstr(const void*a,const void*b){return strcmp(*(char**)a,*(char**)b);}
int indict(const char*s){const char*k=s;return bsearch(&k,dict,nd,sizeof(char*),cmpstr)!=NULL;}
typedef struct{char w[20];int r,c,d;}E;
E th_e[40]; int nth=0; E fe[200]; int nf=0;
int bylen[20][90000]; int nbl[20];
int validate(){
 char seen[300][20]; int ns=0;
 for(int d=0;d<2;d++)for(int a=0;a<N;a++){int b=0;while(b<N){int r=d?b:a,c=d?a:b; if(!g[r][c]){b++;continue;} int s=b; char run[N+1];int n=0; while(b<N&&g[d?b:a][d?a:b]){run[n++]=g[d?b:a][d?a:b];b++;} run[n]=0;
  if(n<2) continue;
  if(d==0&&a==3) return 0;
  int sr=d?s:a,sc=d?a:s,isth=0;
  for(int i=0;i<nth;i++) if(th_e[i].d==d&&th_e[i].r==sr&&th_e[i].c==sc&&!strcmp(th_e[i].w,run)) isth=1;
  if(!isth && !indict(run)) return 0;
  for(int i=0;i<ns;i++) if(!strcmp(seen[i],run)) return 0;
  strcpy(seen[ns++],run);
 }}
 // theme entries must be intact runs
 for(int i=0;i<nth;i++){E*e=&th_e[i];int L=strlen(e->w),dr=e->d,dc=1-e->d; int pr=e->r-dr,pc=e->c-dc,nr=e->r+dr*L,nc=e->c+dc*L;
  if(pr>=0&&pc>=0&&g[pr][pc]) return 0; if(nr<N&&nc<N&&g[nr][nc]) return 0;}
 return 1;}
void rebuild(){memcpy(g,th,sizeof g);for(int i=0;i<nf;i++){int L=strlen(fe[i].w);for(int k=0;k<L;k++)g[fe[i].r+fe[i].d*k][fe[i].c+(1-fe[i].d)*k]=fe[i].w[k];}}
int letters(){int n=0;for(int r=0;r<N;r++)for(int c=0;c<N;c++)n+=g[r][c]!=0;return n;}
int tryadd(){
 int d=rand()%2, L=2+rand()%11; if(rand()%3==0) L=2+rand()%3;
 int r=rand()%N,c=rand()%N; int dr=d,dc=1-d;
 int er=r+dr*(L-1),ec=c+dc*(L-1); if(er>=N||ec>=N) return 0;
 int pr=r-dr,pc=c-dc,nr=er+dr,nc=ec+dc; if(pr>=0&&pc>=0&&g[pr][pc]) return 0; if(nr<N&&nc<N&&g[nr][nc]) return 0;
 char pat[20]; int fixed=0,empty=0;
 for(int i=0;i<L;i++){char ch=g[r+dr*i][c+dc*i]; pat[i]=ch; if(ch)fixed++; else empty++; }
 if(!fixed||!empty) return 0;
 int n=nbl[L]; int start=rand()%n;
 for(int k=0;k<n;k++){const char*w=dict[bylen[L][(start+k)%n]]; int ok=1; for(int i=0;i<L;i++) if(pat[i]&&pat[i]!=w[i]){ok=0;break;} if(!ok) continue;
  char sv[N][N]; memcpy(sv,g,sizeof g);
  for(int i=0;i<L;i++) g[r+dr*i][c+dc*i]=w[i];
  if(validate()){ strcpy(fe[nf].w,w); fe[nf].r=r;fe[nf].c=c;fe[nf].d=d; nf++; return 1;}
  memcpy(g,sv,sizeof g);
 }
 return 0;}
int main(int argc,char**argv){
 srand(atoi(argv[1])); long iters=atol(argv[2]);
 FILE*f=fopen("dict3.txt","r"); char buf[64]; while(fscanf(f,"%63s",buf)==1){dict[nd++]=strdup(buf);} fclose(f);
 qsort(dict,nd,sizeof(char*),cmpstr);
 for(int i=0;i<nd;i++){int L=strlen(dict[i]); if(L<20) bylen[L][nbl[L]++]=i;}
 f=fopen("h17g.txt","r"); for(int r=0;r<N;r++)for(int c=0;c<N;c++){fscanf(f,"%63s",buf); th[r][c]=buf[0]=='.'?0:buf[0]+32;} fclose(f);
 f=fopen("theme17.txt","r"); while(fscanf(f,"%s %d %d %d",th_e[nth].w,&th_e[nth].r,&th_e[nth].c,&th_e[nth].d)==4) nth++; fclose(f);
 memcpy(g,th,sizeof g); if(!validate()){printf("base invalid\n");return 1;}
 int best=0; E bfe[200]; int bnf=0;
 for(long it=0;it<iters;it++){
  E sfe[200]; int snf=nf; memcpy(sfe,fe,sizeof(E)*nf); int old=letters();
  if(nf>0){int k=rand()%3; for(int j=0;j<k&&nf>0;j++){int i=rand()%nf; fe[i]=fe[--nf];}}
  rebuild(); if(!validate()){nf=snf;memcpy(fe,sfe,sizeof(E)*nf);rebuild();continue;}
  for(int t=0;t<300;t++) tryadd();
  int nl=letters();
  if(nl<old-(rand()%100<5?3:0)){nf=snf;memcpy(fe,sfe,sizeof(E)*nf);rebuild();continue;}
  if(nl>best){best=nl;bnf=nf;memcpy(bfe,fe,sizeof(E)*nf); printf("it %ld letters %d (%.1f%%)\n",it,nl,100.0*nl/(N*N));
   for(int r=0;r<N;r++){for(int c=0;c<N;c++)printf("%c ",g[r][c]?g[r][c]-32:'.');printf("\n");} fflush(stdout);}
 }}
