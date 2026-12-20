#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifndef N
#define N 19
#endif
char g[N][N];
typedef struct{int x,w,r,c,d,pref;} Cand;
const char* M[][24]={
{"stockingstuffers","stocking",0},
{"bluestripes",0},
{"goldlines","goldenlines","aurumlines","goldhexes","goldstrokes","goldgeometry",0},
{"solidgold","puregold","unmixedgold","solidgolden","solidaurum","pureaurum","allgold",0},
{"blueferns","navyferns","navyflora","bluefronds","navyfronds","blueleaves","navyleaves","blueplants","navyplants","blueflora","bluefern","navyfern",0},
{"telescope","telescopic","spyglass","optics","scope",0},
{"exit","game","escape",0},
{"dandelion",0},
{"embroidery","embroider","needlework","needlepoint",0},
{"stickerbook","stickers","stickerscenes",0},
{"carve","carving","whittling","whittle","chisels","knives","carvingtools","carvingknives",0},
{"headset","gamingheadset","microphone","gamingmic","headphones",0},
{"diamond","diamondart","gemart","gemcoasters",0},
{"needlepunch","punchneedle","tufting",0},
{"sakura","train","trainpuzzle","cherrytree","cherryblossom","blossom","jtrain","japanesetrain","cherrypuzzle",0},
{"greenhouse","plantshop","woodpuzzle","threedpuzzle","woodenpuzzle","hothouse",0},
{"booknook","bookpuzzle","woodnook","puzzlenook","nookpuzzle",0},
{"clothing","halara","clothes","cuteclothing","cuteclothes","apparel","attire","outfits",0},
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
{"treadmill","walkingpad","runningpad","pad",0},
};

int NG=18, NL=9;
int fits(const char*w,int r,int c,int d){
 int dr=d, dc=1-d, L=strlen(w); int er=r+dr*(L-1), ec=c+dc*(L-1);
 if(r<0||c<0||er>=N||ec>=N) return -1;
 int pr=r-dr,pc=c-dc; if(pr>=0&&pc>=0&&g[pr][pc]) return -1;
 int nr=er+dr,nc=ec+dc; if(nr<N&&nc<N&&g[nr][nc]) return -1;
 int x=0,lastf=-5;
 for(int i=0;i<L;i++){int rr=r+dr*i,cc=c+dc*i;
  if(g[rr][cc]){ if(g[rr][cc]!=w[i]) return -1; if(i>0&&g[rr-dr][cc-dc]&&(x>0)&&lastf==i-1) return -1; lastf=i; x++; }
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
