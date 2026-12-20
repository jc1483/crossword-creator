#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#define N 17
char fixedc[N][N]; char g[N][N]; char isfree[N][N];
typedef struct{char w[20];int r,c,d;}E; E th[40]; int nth=0;
char *dict[400000]; int nd=0; int *bylen[20]; int nbl[20];
typedef struct{int r,c,d,L; int cells[20][2]; int assigned; int fixedall;}Slot; Slot sl[300]; int ns=0;
int slotAt[N][N][2];
long nodes,limit;
int matches(const char*w,Slot*s){for(int i=0;i<s->L;i++){char ch=g[s->cells[i][0]][s->cells[i][1]]; if(ch&&ch!=w[i])return 0;}return 1;}
int countc(Slot*s,int cap){int n=0;for(int k=0;k<nbl[s->L];k++){if(matches(dict[bylen[s->L][k]],s)){if(++n>=cap)return n;}}return n;}
char usedw[300][20]; int nu=0;
int isused(const char*w){for(int i=0;i<nu;i++)if(!strcmp(usedw[i],w))return 1;return 0;}
int solve(){
 if(++nodes>limit) return -1;
 int best=-1,bc=1<<30;
 for(int i=0;i<ns;i++) if(!sl[i].assigned){int c=countc(&sl[i],bc); if(c<bc){bc=c;best=i;} if(bc==0) return 0;}
 if(best<0) return 1;
 Slot*s=&sl[best]; int L=s->L; int n=nbl[L];
 int st=rand()%n; char sv[20]; for(int i=0;i<L;i++) sv[i]=g[s->cells[i][0]][s->cells[i][1]];
 for(int k=0;k<n;k++){const char*w=dict[bylen[L][(st+k)%n]]; if(!matches(w,s)||isused(w)) continue;
  for(int i=0;i<L;i++) g[s->cells[i][0]][s->cells[i][1]]=w[i];
  s->assigned=1; strcpy(usedw[nu++],w);
  // forward check crossing slots
  int ok=1; for(int i=0;i<L&&ok;i++){int o=slotAt[s->cells[i][0]][s->cells[i][1]][1-s->d]; if(o>=0&&!sl[o].assigned&&countc(&sl[o],1)==0) ok=0;}
  if(ok){int r=solve(); if(r) return r;}
  s->assigned=0; nu--; for(int i=0;i<L;i++) g[s->cells[i][0]][s->cells[i][1]]=sv[i];
 }
 return 0;
}
int main(int argc,char**argv){
 srand(atoi(argv[1])); limit=atol(argv[2]);
 char b[64]; FILE*f=fopen(argv[3],"r"); // SA grid: letters/dots
 char sag[N][N]; for(int r=0;r<N;r++)for(int c=0;c<N;c++){if(fscanf(f,"%63s",b)!=1)return 1; sag[r][c]=b[0]=='.'?0:b[0]+32;} fclose(f);
 f=fopen(argv[4],"r"); for(int r=0;r<N;r++)for(int c=0;c<N;c++){if(fscanf(f,"%63s",b)!=1)return 1; fixedc[r][c]=b[0]=='.'?0:b[0]+32;} fclose(f);
 f=fopen(argv[5],"r"); while(fscanf(f,"%s %d %d %d",th[nth].w,&th[nth].r,&th[nth].c,&th[nth].d)==4) nth++; fclose(f);
 f=fopen("xw4.txt","r"); while(fscanf(f,"%63s",b)==1) dict[nd++]=strdup(b); fclose(f);
 for(int L=0;L<20;L++){bylen[L]=malloc(sizeof(int)*nd);nbl[L]=0;} for(int i=0;i<nd;i++){int L=strlen(dict[i]); if(L<20) bylen[L][nbl[L]++]=i;}
 // grid: theme letters fixed, free letter cells = 0 (variable), blacks = '#'
 for(int r=0;r<N;r++)for(int c=0;c<N;c++){ if(fixedc[r][c]) g[r][c]=fixedc[r][c]; else if(sag[r][c]) g[r][c]=0, isfree[r][c]=1; else g[r][c]='#'; }
 memset(slotAt,-1,sizeof slotAt);
 for(int d=0;d<2;d++)for(int a=0;a<N;a++){int bb=0;while(bb<N){int r=d?bb:a,c=d?a:bb; if(g[r][c]=='#'){bb++;continue;} int s=bb; int L=0; int hasfree=0; while(bb<N&&g[d?bb:a][d?a:bb]!='#'){ if(isfree[d?bb:a][d?a:bb]) hasfree=1; bb++;L++;}
  if(L<2) continue; int sr=d?s:a,sc=d?a:s;
  int isth=0; for(int i=0;i<nth;i++) if(th[i].d==d&&th[i].r==sr&&th[i].c==sc&&(int)strlen(th[i].w)==L) isth=1;
  if(isth) continue;
  if(!hasfree){ char w[20]; for(int i=0;i<L;i++) w[i]=g[sr+d*i][sc+(1-d)*i]; w[L]=0; int found=0; for(int k=0;k<nbl[L];k++) if(!strcmp(dict[bylen[L][k]],w)) found=1; if(!found){printf("fixed run invalid %s\n",w);return 1;} strcpy(usedw[nu++],w); continue; }
  Slot*S=&sl[ns]; S->r=sr;S->c=sc;S->d=d;S->L=L;S->assigned=0; for(int i=0;i<L;i++){S->cells[i][0]=sr+d*i;S->cells[i][1]=sc+(1-d)*i; slotAt[sr+d*i][sc+(1-d)*i][d]=ns;} ns++;
 }}
 // cells that are free but in no slot (isolated single) -> need letter anyway: leave '?'
 nodes=0; int r=solve();
 if(r==1){ int L=0; for(int rr=0;rr<N;rr++)for(int cc=0;cc<N;cc++) L+=g[rr][cc]!='#';
  printf("SOLVED letters %d (%.1f%%) nodes %ld\n",L,100.0*L/(N*N),nodes);
  for(int rr=0;rr<N;rr++){for(int cc=0;cc<N;cc++)printf("%c ",g[rr][cc]=='#'?'.':(g[rr][cc]?g[rr][cc]-32:'?'));printf("\n");}
 } else printf("FAIL r=%d nodes %ld slots %d\n",r,nodes,ns);
}
