
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <math.h>
#ifndef N
#define N 17
#endif
#ifndef UNCH
#define UNCH 1.0
#endif
#ifndef BRA
#define BRA 6
#endif
#ifndef BRB
#define BRB 8
#endif
#ifndef TRIES
#define TRIES 20
#endif
const char* M[][24]={
{"stockingstuffers","stocking",0},
{"bluestripes",0},
{"goldlines","goldenlines","aurumlines","goldhexes","goldstrokes","goldgeometry",0},
{"solidgold","puregold","unmixedgold","solidgolden","solidaurum","pureaurum",0},
{"blueferns","navyferns","navyflora","bluefronds","navyfronds","blueleaves","navyleaves","blueplants","navyplants","blueflora",0},
{"telescope","telescopic","spyglass","optics",0},
{"exit","game","escape",0},
{"dandelion",0},
{"embroidery","embroider","needlework","needlepoint",0},
{"stickerbook","stickers","stickerscenes",0},
{"carve","carving","whittling","whittle","chisels","knives","carvingtools","carvingknives",0},
{"headset","gamingheadset","microphone","gamingmic",0},
{"diamond","diamondart","gemart","gemcoasters",0},
{"needlepunch","punchneedle","tufting",0},
{"sakura","train","trainpuzzle","cherrytree","cherryblossom","blossom","jtrain","japanesetrain","cherrypuzzle",0},
{"greenhouse","plantshop","woodpuzzle","threedpuzzle","woodenpuzzle",0},
{"booknook","bookpuzzle","woodnook","puzzlenook","nookpuzzle",0},
{"clothing","halara","clothes","cuteclothing","cuteclothes",0},
};
const char* LOW[][24]={
{"hedgehog","hedge",0},
{"steamers","steam","showersteam","steamy",0},
{"wafers","cookies","wafer","piroulines",0},
{"tractor","metalpuzzle","metal","farming","farmpuzzle",0},
{"stitch","crossstitch","stitchery",0},
{"adhesives","stickies",0},
{"felt","felted","felting","feltneedle","feltneedling","tufting",0},
{"bookshelf","shelf","cubbies","cubes","cubicles",0},
{"treadmill","walkingpad","runningpad","pad",0}};

#define NG 18
#define NL 9
#define NT 27
const char** GR[NT];
#define MAXW 400000
char *W[MAXW]; int nw=0; int wgroup[MAXW]; int wpref[MAXW];
int lwn[N+1]; int *lw[N+1]; uint64_t *bits[N+1][N][26]; int nbk[N+1];
char *hashk[1<<20]; int hashv[1<<20];
unsigned long hs(const char*s){unsigned long h=1469598103934665603UL; while(*s){h^=(unsigned char)*s++; h*=1099511628211UL;} return h;}
int lookup(const char*s){unsigned long h=hs(s)&((1<<20)-1); while(hashk[h]){if(!strcmp(hashk[h],s))return hashv[h]; h=(h+1)&((1<<20)-1);} return -1;}
int addword(const char*s){int i=lookup(s); if(i>=0) return i; unsigned long h=hs(s)&((1<<20)-1); while(hashk[h]) h=(h+1)&((1<<20)-1); W[nw]=strdup(s); wgroup[nw]=-1; wpref[nw]=0; hashk[h]=W[nw]; hashv[h]=nw; return nw++;}
uint64_t tmp[8000];
// pattern count into tmp; returns popcount (capped at cap)
int pcount(int L,const char*pat,int cap){ int nb=nbk[L]; int first=1;
 for(int i=0;i<L;i++) if(pat[i]){ uint64_t*b=bits[L][i][pat[i]-'a']; if(first){memcpy(tmp,b,8*nb);first=0;} else for(int k=0;k<nb;k++) tmp[k]&=b[k]; }
 if(first){ for(int k=0;k<nb;k++) tmp[k]=~0ULL; if(lwn[L]%64) tmp[nb-1]=(1ULL<<(lwn[L]%64))-1; }
 int n=0; for(int k=0;k<nb;k++){ n+=__builtin_popcountll(tmp[k]); if(n>=cap) return n;} return n;}
// ---------- pattern ----------
char blk[N][N];
typedef struct{int r,c,d,L;}Run; Run runs[2*N*N]; int nr;
void getruns(){nr=0; for(int d=0;d<2;d++)for(int a=0;a<N;a++){int b=0; while(b<N){int r=d?b:a,c=d?a:b; if(blk[r][c]){b++;continue;} int s=b; while(b<N&&!blk[d?b:a][d?a:b]) b++; int L=b-s; runs[nr].r=d?s:a; runs[nr].c=d?a:s; runs[nr].d=d; runs[nr].L=L; nr++; }}}
int glen[NT][24]; int ngl[NT];
int matchto[2*N*N], seenv[2*N*N];
int tryk(int gi){ for(int j=0;j<nr;j++){ if(runs[j].L<3||seenv[j]) continue; int ok=0; for(int k=0;k<ngl[gi];k++) if(glen[gi][k]==runs[j].L) ok=1; if(!ok) continue; seenv[j]=1; if(matchto[j]<0||tryk(matchto[j])){matchto[j]=gi;return 1;} } return 0;}
int unmatched(){ for(int j=0;j<nr;j++) matchto[j]=-1; int um=0; for(int gi=0;gi<NT;gi++){ memset(seenv,0,sizeof(int)*nr); if(!tryk(gi)) um++; } return um;}
int connected(){int seen[N][N]={{0}},q[N*N][2],h=0,t=0,tot=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++)if(!blk[r][c]){tot++; if(!t){q[t][0]=r;q[t][1]=c;t++;seen[r][c]=1;}}
 while(h<t){int r=q[h][0],c=q[h][1];h++;int dd[4][2]={{0,1},{1,0},{0,-1},{-1,0}};
  for(int k=0;k<4;k++){int a=r+dd[k][0],b=c+dd[k][1]; if(a>=0&&b>=0&&a<N&&b<N&&!blk[a][b]&&!seen[a][b]){seen[a][b]=1;q[t][0]=a;q[t][1]=b;t++;}}}
 return t==tot;}
double pcost(){ getruns(); double c=0; for(int j=0;j<nr;j++){ if(runs[j].L==2) c+=6; else if(runs[j].L==1) c+=UNCH; else if(runs[j].L>11) c+=0.5*(runs[j].L-11); }
 c+=12*unmatched(); if(!connected()) c+=40; return c;}
// ---------- CSP ----------
typedef struct{int r,c,d,L; int cells[N][2]; int w; }Slot; Slot sl[2*N*N]; int ns; int slotAt[N][N][2];
char g[N][N];
int used[MAXW]; long nodes, limit;
int gplaced[NT];
void getpat(Slot*s,char*p){for(int i=0;i<s->L;i++)p[i]=g[s->cells[i][0]][s->cells[i][1]];}
void put(Slot*s,int w,char*save){for(int i=0;i<s->L;i++){save[i]=g[s->cells[i][0]][s->cells[i][1]]; g[s->cells[i][0]][s->cells[i][1]]=W[w][i];} s->w=w; used[w]=1;}
void unput(Slot*s,char*save){used[s->w]=0; s->w=-1; for(int i=0;i<s->L;i++) g[s->cells[i][0]][s->cells[i][1]]=save[i];}
int crossok(Slot*s){ char p[N]; for(int i=0;i<s->L;i++){int o=slotAt[s->cells[i][0]][s->cells[i][1]][1-s->d]; if(o<0||sl[o].w>=0) continue; getpat(&sl[o],p); if(pcount(sl[o].L,p,1)==0) return 0;} return 1;}
int matchp(int w,char*p,int L){for(int i=0;i<L;i++) if(p[i]&&p[i]!=W[w][i]) return 0; return 1;}
int fillB();
int placeA(int depth){
 if(++nodes>limit) return -1;
 // pick group with fewest options
 int bg=-1,bc=1<<30; static int optS[NT][4000],optW[NT][4000]; int nopt[NT];
 for(int gi=0;gi<NT;gi++){ if(gplaced[gi]) continue; int n=0;
  for(int k=0;GR[gi][k];k++){ int w=lookup(GR[gi][k]); if(w<0) continue; int L=strlen(W[w]); if(L>N) continue;
   for(int j=0;j<ns;j++){ if(sl[j].w>=0||sl[j].L!=L) continue; char p[N]; getpat(&sl[j],p); if(!matchp(w,p,L)) continue;
     char sv[N]; put(&sl[j],w,sv); int ok=crossok(&sl[j]); unput(&sl[j],sv); if(!ok) continue;
     if(n<4000){optS[gi][n]=j;optW[gi][n]=w;n++;} } }
  nopt[gi]=n; if(n==0) return 0; if(n<bc){bc=n;bg=gi;} }
 if(bg<0) return fillB();
 int n=nopt[bg]; int ord[4000]; for(int i=0;i<n;i++) ord[i]=i;
 // sort by pref (primary first) with random shuffle within
 for(int i=n-1;i>0;i--){int j=rand()%(i+1);int t=ord[i];ord[i]=ord[j];ord[j]=t;}
 for(int i=0;i<n;i++)for(int j=i+1;j<n;j++) if(wpref[optW[bg][ord[j]]]<wpref[optW[bg][ord[i]]]){int t=ord[i];ord[i]=ord[j];ord[j]=t;}
 int tries=0;
 for(int i=0;i<n&&tries<BRA;i++){ int j=optS[bg][ord[i]], w=optW[bg][ord[i]]; char sv[N]; put(&sl[j],w,sv); gplaced[bg]=1; tries++;
   int r=placeA(depth+1); if(r) return r; gplaced[bg]=0; unput(&sl[j],sv);} 
 return 0;}
int candbuf[64][400];
int fillB(){
 if(++nodes>limit) return -1;
 int best=-1,bc=1<<30; char p[N];
 for(int j=0;j<ns;j++){ if(sl[j].w>=0) continue; getpat(&sl[j],p); int c=pcount(sl[j].L,p,bc); if(c<bc){bc=c;best=j;} if(bc==0) return 0; }
 if(best<0) return 1;
 Slot*s=&sl[best]; getpat(s,p); pcount(s->L,p,1<<30);
 int L=s->L; int cand[400]; int nc=0; int nb=nbk[L]; int tot=0; uint64_t loc[8000]; memcpy(loc,tmp,8*nb);
 for(int k=0;k<nb;k++) tot+=__builtin_popcountll(loc[k]);
 // reservoir sample up to 60 candidates
 int seen=0; for(int k=0;k<nb;k++){uint64_t x=loc[k]; while(x){int b=__builtin_ctzll(x); x&=x-1; int w=lw[L][k*64+b]; if(wgroup[w]>=0||used[w]) continue; seen++; if(nc<60) cand[nc++]=w; else {int r=rand()%seen; if(r<60) cand[r]=w;} }}
 for(int i=nc-1;i>0;i--){int j=rand()%(i+1);int t=cand[i];cand[i]=cand[j];cand[j]=t;}
 for(int i=0;i<nc&&i<BRB;i++){ char sv[N]; put(s,cand[i],sv); if(crossok(s)){int r=fillB(); if(r) return r;} unput(s,sv);} 
 return 0;}
int main(int argc,char**argv){
 int seed=atoi(argv[1]); int B=atoi(argv[2]); long pit=atol(argv[3]); limit=atol(argv[4]); int restarts=atoi(argv[5]);
 srand(seed);
 for(int i=0;i<NG;i++)GR[i]=M[i]; for(int i=0;i<NL;i++)GR[NG+i]=LOW[i];
 FILE*f=fopen("xw4.txt","r"); char b[64]; while(fscanf(f,"%63s",b)==1){ if(strlen(b)>=3&&strlen(b)<=N) addword(b);} fclose(f);
 for(int gi=0;gi<NT;gi++){ngl[gi]=0; for(int k=0;GR[gi][k];k++){int L=strlen(GR[gi][k]); if(L>N) continue; int w=addword(GR[gi][k]); wgroup[w]=gi; wpref[w]=k; int dup=0; for(int q=0;q<ngl[gi];q++) if(glen[gi][q]==L) dup=1; if(!dup) glen[gi][ngl[gi]++]=L;}}
 for(int L=3;L<=N;L++){lwn[L]=0;} for(int i=0;i<nw;i++){int L=strlen(W[i]); lwn[L]++;}
 for(int L=3;L<=N;L++){lw[L]=malloc(sizeof(int)*(lwn[L]+1)); nbk[L]=(lwn[L]+63)/64; for(int i=0;i<L;i++)for(int c=0;c<26;c++) bits[L][i][c]=calloc(nbk[L]+1,8); lwn[L]=0;}
 for(int i=0;i<nw;i++){int L=strlen(W[i]); int k=lwn[L]++; lw[L][k]=i; for(int j=0;j<L;j++) bits[L][j][W[i][j]-'a'][k/64]|=1ULL<<(k%64);}
 // pattern SA
 for(int rs=0;rs<restarts;rs++){
 memset(blk,0,sizeof blk); int cnt=0; while(cnt<B){int r=rand()%N,c=rand()%N; if(!blk[r][c]){blk[r][c]=1;cnt++;}}
 double cur=pcost(),best=1e9; char bb[N][N];
 for(long it=0;it<pit;it++){ double T=2.0*(1-(double)it/pit)+0.02; int r1,c1,r2,c2; do{r1=rand()%N;c1=rand()%N;}while(!blk[r1][c1]); do{r2=rand()%N;c2=rand()%N;}while(blk[r2][c2]);
  blk[r1][c1]=0;blk[r2][c2]=1; double nc=pcost(); if(nc<=cur||exp((cur-nc)/T)>(double)rand()/RAND_MAX){cur=nc; if(cur<best){best=cur;memcpy(bb,blk,sizeof blk);}} else {blk[r1][c1]=1;blk[r2][c2]=0;} }
 memcpy(blk,bb,sizeof blk); getruns(); int um=unmatched(); int two=0,one=0; for(int j=0;j<nr;j++){if(runs[j].L==2)two++; if(runs[j].L==1)one++;}
 fprintf(stderr,"pattern cost %.1f unmatched %d two %d unchecked %d\n",best,um,two,one);
 if(um||two) continue;
 // build slots
 ns=0; memset(slotAt,-1,sizeof slotAt);
 for(int j=0;j<nr;j++){ if(runs[j].L<3) continue; Slot*s=&sl[ns]; s->r=runs[j].r;s->c=runs[j].c;s->d=runs[j].d;s->L=runs[j].L;s->w=-1; for(int i=0;i<s->L;i++){s->cells[i][0]=s->r+s->d*i; s->cells[i][1]=s->c+(1-s->d)*i; slotAt[s->cells[i][0]][s->cells[i][1]][s->d]=ns;} ns++; }
 for(int t=0;t<TRIES;t++){
  memset(g,0,sizeof g); for(int r=0;r<N;r++)for(int c=0;c<N;c++) if(blk[r][c]) g[r][c]='#';
  for(int j=0;j<ns;j++) sl[j].w=-1; memset(used,0,sizeof(int)*nw); memset(gplaced,0,sizeof gplaced); nodes=0;
  int res=placeA(0);
  fprintf(stderr,"  try %d res %d nodes %ld\n",t,res,nodes);
  if(res==1){ int L=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) L+=!blk[r][c];
   printf("SOLVED letters %d/%d (%.1f%%)\n",L,N*N,100.0*L/(N*N));
   for(int r=0;r<N;r++){for(int c=0;c<N;c++)printf("%c ",blk[r][c]?'.':g[r][c]-32);printf("\n");}
   for(int j=0;j<ns;j++) printf("%s %s %d %d %c\n",wgroup[sl[j].w]>=0?"THEME":"fill",W[sl[j].w],sl[j].r+1,sl[j].c+1,"AD"[sl[j].d]);
   fflush(stdout); return 0; }
 }}
 printf("none\n"); return 0;
}
