#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define N 15
char g[N][N];
typedef struct{int x,w,r,c,d,pref;} Cand;
const char* M[][16]={
{"stocking",0},
{"bluestripes","navystripes","bluelines","navylines","bluebands","navybands","bluestreaks","navystreaks",0},
{"goldlines","goldenlines","aurumlines","goldhexes","goldstrokes","goldgeometry",0},
{"solidgold","puregold","unmixedgold","solidgolden","solidaurum","pureaurum","monochromegold",0},
{"blueferns","navyferns","bluefronds","navyfronds","blueleaves","navyleaves","blueplants","navyplants","blueflora","navyflora","bluefoliage","navyfoliage","bluegreenery",0},
{"telescope","telescopic","spyglass","optics",0},
{"exit","game","escape",0},
{"dandelion",0},
{"embroidery","embroider","needlework","needlepoint","stitchery",0},
{"stickerbook","stickers","stickerscenes",0},
{"carve","carving","whittling","whittle","chisels","knives","carvingtools","carvingknives",0},
{"headset","gamingheadset","microphone","gamingmic",0},
{"diamond","diamondart","gemart","gemcoasters",0},
{"needlepunch","tufting","punchneedle",0},
{"sakura","train","trainpuzzle","cherrytree","cherryblossom","blossom","jtrain","japanesetrain","cherrypuzzle",0},
{"greenhouse","woodpuzzle","threedpuzzle","woodenpuzzle","plantshop",0},
{"booknook","bookpuzzle","woodnook","puzzlenook","nookpuzzle",0},
{"clothing","clothes","halara","cuteclothing","cuteclothes",0},
};
const char* LOW[][16]={
{"hedgehog","hedge",0},{"steamers","steam","showersteam","steamy",0},{"wafers","cookies","wafer","piroulines",0},
{"tractor","metalpuzzle","metal","farming","farmpuzzle",0},{"stitch","crossstitch",0},{"adhesives","stickies",0},
{"felt","felted","felting","feltneedle","feltneedling",0},{"bookshelf","shelf","cubbies","cubes","cubicles",0},
{"treadmill","walkingpad","runningpad",0}};
int NG=18, NL=9;
int fits(const char*w,int r,int c,int d){
 int dr=d, dc=1-d, L=strlen(w); int er=r+dr*(L-1), ec=c+dc*(L-1);
 if(r<0||c<0||er>=N||ec>=N) return -1;
 int pr=r-dr,pc=c-dc; if(pr>=0&&pc>=0&&g[pr][pc]) return -1;
 int nr=er+dr,nc=ec+dc; if(nr<N&&nc<N&&g[nr][nc]) return -1;
 int x=0;
 for(int i=0;i<L;i++){int rr=r+dr*i,cc=c+dc*i;
  if(g[rr][cc]){ if(g[rr][cc]!=w[i]) return -1; x++; }
  else { for(int s=-1;s<=1;s+=2){int ar=rr+dc*s,ac=cc+dr*s; if(ar>=0&&ac>=0&&ar<N&&ac<N&&g[ar][ac]) return -1;} }
 }
 if(x==L) return -1; return x;
}
int gen(const char**ws,Cand*out,int first){
 int n=0;
 for(int wi=0;ws[wi];wi++){const char*w=ws[wi];int L=strlen(w); if(L>N) continue;
  for(int d=0;d<2;d++)for(int r=0;r<N;r++)for(int c=0;c<N;c++){
   int x=fits(w,r,c,d);
   if(first? x==0 && ((d==0&&r==7&&c==(N-L)/2)||0) : x>0){out[n].x=x;out[n].w=wi;out[n].r=r;out[n].c=c;out[n].d=d;out[n].pref=wi;n++;}
  }}
 return n;
}
void put(const char*w,int r,int c,int d){int L=strlen(w);for(int i=0;i<L;i++)g[r+d*i][c+(1-d)*i]=w[i];}
long nodes,limit; int used[32]; int pw[32],pr_[32],pc_[32],pd[32]; int depth;
int K;
int cmp(const void*a,const void*b){const Cand*A=a,*B=b; int sa=A->x*10-A->pref*3+(rand()%5), sb=B->x*10-B->pref*3+(rand()%5); return sb-sa;}
Cand buf[40][20000];
int bestp=0; char bestg[N][N]; int bestused[32],bestw[32];
int rec(int placed){
 if(placed>bestp){bestp=placed;memcpy(bestg,g,sizeof g);memcpy(bestused,used,sizeof used);memcpy(bestw,pw,sizeof pw);}
 if(++nodes>limit) return 0;
 if(placed==NG) return 1;
 int bg=-1,bn=1<<30;
 for(int gi=0;gi<NG;gi++) if(!used[gi]){ int n=gen(M[gi],buf[placed],placed==0); if(n==0) return 0; if(n<bn){bn=n;bg=gi;} if(placed==0) break; }
 int n=gen(M[bg],buf[placed],placed==0);
 qsort(buf[placed],n,sizeof(Cand),cmp);
 char sv[N][N]; memcpy(sv,g,sizeof g);
 for(int i=0;i<n&&i<K;i++){Cand c=buf[placed][i];
  put(M[bg][c.w],c.r,c.c,c.d); used[bg]=1; pw[bg]=c.w;pr_[bg]=c.r;pc_[bg]=c.c;pd[bg]=c.d;
  if(rec(placed+1)) return 1;
  used[bg]=0; memcpy(g,sv,sizeof g);
 }
 return 0;
}
int main(int argc,char**argv){
 int tries=atoi(argv[1]); limit=atol(argv[2]); K=atoi(argv[3]); int want=argc>4?atoi(argv[4]):1; int found=0;
 for(int s=0;s<tries;s++){ srand(s); memset(g,0,sizeof g); memset(used,0,sizeof used); nodes=0;
  if(rec(0)){
   int subs=0; for(int i=0;i<NG;i++) if(pw[i]) subs++;
   // add low
   int nl=0; char lowused[16]={0};
   for(int pass=0;pass<2;pass++) for(int li=0;li<NL;li++){ if(lowused[li]) continue; Cand cs[20000]; int n=gen(LOW[li],cs,0); if(n){qsort(cs,n,sizeof(Cand),cmp); put(LOW[li][cs[0].w],cs[0].r,cs[0].c,cs[0].d); lowused[li]=1; nl++; printf("LOW %s %d %d %c\n",LOW[li][cs[0].w],cs[0].r,cs[0].c,"AD"[cs[0].d]);}}
   printf("seed %d subs %d low %d\n",s,subs,nl);
   for(int i=0;i<NG;i++) printf("%s %d %d %c\n",M[i][pw[i]],pr_[i],pc_[i],"AD"[pd[i]]);
   for(int r=0;r<N;r++){for(int c=0;c<N;c++) printf("%c ",g[r][c]?g[r][c]-32:'.'); printf("\n");}
   fflush(stdout); if(++found>=want) break;
  }
 }
 printf("best partial %d\n",bestp); for(int i=0;i<NG;i++) printf("%s:%s ",M[i][0],bestused[i]?M[i][bestw[i]]:"MISSING"); printf("\n");
 for(int r=0;r<N;r++){for(int c=0;c<N;c++) printf("%c ",bestg[r][c]?bestg[r][c]-32:'.'); printf("\n");}
}
