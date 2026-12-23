// corefill: fill only a window ("core") of a black-square pattern (idea 3, core first).
// Cells outside the window are wild (never branched on); slots with no cell in the window are dropped, so a failing slot far
// from the core does not block it. Slots that cross the window edge keep their full length (the black squares are fixed).
// args: grid (solver format: '#' black, '.' open, letters fixed) dict r0 c0 r1 c1 secs seed
// output: RESULT solved|unsat|timeout|fail_root ..., then (if solved) N lines: window letters, '#' black, '_' elsewhere
#include "aclib.h"
static void drop_slot(int s){ sdrop[s]=1; for(int i=0;i<sl[s].L;i++){ int r=sl[s].cr[i],c=sl[s].cc[i]; slotAt[r][c][sl[s].d]=-1; int t=sl[s].xs[i]; if(t>=0){ int j=sl[s].xp[i]; sl[t].xs[j]=-1; } sl[s].xs[i]=-1; } }
int main(int argc,char**argv){
 if(argc<8){ fprintf(stderr,"usage: corefill grid dict r0 c0 r1 c1 secs [seed]\n"); return 1; }
 srand(argc>8?atoi(argv[8]):1);
 FILE*f=fopen(argv[1],"r"); char line[256]; N=0;
 while(fgets(line,sizeof line,f)){ int k=0; for(char*p=line;*p;p++){ if(*p=='#'||*p=='.'||(*p>='a'&&*p<='z')||(*p>='A'&&*p<='Z')) grid[N][k++]=(*p>='A'&&*p<='Z')?*p+32:*p; } if(k) N++; }
 fclose(f);
 int r0=atoi(argv[3]),c0=atoi(argv[4]),r1=atoi(argv[5]),c1=atoi(argv[6]);
 load_dict(argv[2]);
 if(!setup_grid()){ printf("RESULT fail_setup\n"); return 0; }
 #define IN(r,c) ((r)>=r0&&(r)<=r1&&(c)>=c0&&(c)<=c1)
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) wild[r][c]=!IN(r,c);
 int kept=0;
 for(int s=0;s<ns;s++){ int in=0; for(int i=0;i<sl[s].L;i++) if(IN(sl[s].cr[i],sl[s].cc[i])) in=1;
   if(!in) drop_slot(s); else kept++; }
 double ls; if(!root_ac(&ls)){ printf("RESULT fail_root slots %d\n",kept); return 0; }
 int r=solve(atof(argv[7]));
 printf("RESULT %s nodes %ld slots %d\n",r==1?"solved":r==-1?"timeout":"unsat",nodes,kept);
 if(r==1) for(int a=0;a<N;a++){ for(int c=0;c<N;c++){ char ch=grid[a][c];
     if(ch=='#') printf("# "); else if(IN(a,c)){ int m=cellmask(a,c); printf("%c ",m&&!(m&(m-1))?'A'+__builtin_ctz(m):'?'); } else printf("_ "); } printf("\n"); }
 return 0; }
