#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#define N 17
#define MAXNODE 3000000
int tr[MAXNODE][26]; char term[MAXNODE]; int nn=1; // term:1 dict word, 2 theme word
void ins(const char*w,int t){int p=0;for(;*w;w++){int c=*w-'a';if(c<0||c>25)return;if(!tr[p][c])tr[p][c]=nn++;p=tr[p][c];} if(!term[p]||t==2) term[p]=t;}
char fixedc[N][N]; // 0 free, '#' cap, letter theme
char g[N][N]; // '#' black or letter
typedef struct{char w[20];int r,c,d;}E; E th[40]; int nth=0;
int budget; long nodes,limit; int blacks;
// run state: for across, node index of current run prefix (-1 if no run)
int acc[N][N], dwn[N][N]; // trie node after including cell (r,c), or -1 if black
char used[400][20]; int nused=0;
int bestL=0; int maxidx=0; char bestg[N][N];
int lettersTotal=0;
int checkclose(int r,int c,int d,int node){ // run ending at (r,c) inclusive; node is trie node of run
 // determine run start & length
 int len=0,sr=r,sc=c; while(sr>=0&&sc>=0&&g[sr][sc]!='#'){len++; if(d==0)sc--; else sr--;}
 if(d==0)sc++; else sr++;
 if(len<=1) return 1;
 if(!term[node]) return 0;
 char w[20]; for(int i=0;i<len;i++) w[i]=g[sr+(d?i:0)][sc+(d?0:i)]; w[len]=0;
 if(term[node]==2){ for(int i=0;i<nth;i++) if(th[i].d==d&&th[i].r==sr&&th[i].c==sc&&!strcmp(th[i].w,w)) return 1; return 0; }
 // theme entry must be closed exactly: if this run equals theme cells region, it's fine via term 2 path; dict word here
 // ensure not a theme location (a theme entry starting here same dir must match)
 for(int i=0;i<nth;i++) if(th[i].d==d&&th[i].r==sr&&th[i].c==sc) return 0;
 for(int i=0;i<nused;i++) if(!strcmp(used[i],w)) return 0;
 strcpy(used[nused++],w); return 2; // 2 => pushed
}

int validterm(int r,int c,int d,int node,const char*extra,int ne){ // run through (r,c) plus fixed extra letters, ending; check term
 int len=0,sr=r,sc=c; while(sr>=0&&sc>=0&&g[sr][sc]&&g[sr][sc]!='#'){len++; if(d==0)sc--; else sr--;}
 if(d==0)sc++; else sr++;
 len+=ne; if(len<=1) return 1; if(!term[node]) return 0;
 if(term[node]==2){ for(int i=0;i<nth;i++) if(th[i].d==d&&th[i].r==sr&&th[i].c==sc&&(int)strlen(th[i].w)==len) return 1; return 0;}
 for(int i=0;i<nth;i++) if(th[i].d==d&&th[i].r==sr&&th[i].c==sc) return 0;
 return 1;
}
int ahead(int r,int c,int d,int node){ // walk fixed letters after (r,c) in dir d
 char ex[20];int ne=0; int rr=r+d,cc=c+(1-d);
 while(rr<N&&cc<N&&fixedc[rr][cc]&&fixedc[rr][cc]!='#'){ node=tr[node][fixedc[rr][cc]-'a']; if(!node) return 0; ex[ne++]=fixedc[rr][cc]; rr+=d;cc+=1-d;}
 if(rr>=N||cc>=N||fixedc[rr][cc]=='#') return validterm(r,c,d,node,ex,ne);
 return 1;
}
int order26[26];
const char*freq="etaoinsrhldcumfpgwybvkxjqz";
int dfs(int idx){
 if(++nodes>limit) return -1; if(idx>maxidx)maxidx=idx;
 if(idx==N*N){ int L=0;for(int r=0;r<N;r++)for(int c=0;c<N;c++)L+=g[r][c]!='#'; if(L>bestL){bestL=L;memcpy(bestg,g,sizeof g);} return 1; }
 int r=idx/N,c=idx%N;
 char opts[30];int no=0;
 if(fixedc[r][c]=='#') opts[no++]='#';
 else if(fixedc[r][c]) opts[no++]=fixedc[r][c];
 else { // letters in randomized freq order, black at random position biased late
   char tmp[26]; memcpy(tmp,freq,26); for(int i=0;i<26;i++){int j=i+rand()%((i<8)?3:4); if(j>25)j=25; char t=tmp[i];tmp[i]=tmp[j];tmp[j]=t;}
   int bp = (rand()%100<15)?rand()%4: 26; // usually black last
   for(int i=0;i<26;i++){ if(i==bp) opts[no++]='#'; opts[no++]=tmp[i]; } if(bp>=26) opts[no++]='#';
 }
 for(int k=0;k<no;k++){char ch=opts[k]; int nusedSave=nused; int ok=1;
  if(ch=='#'){
    if(!fixedc[r][c]&&blacks>=budget) continue;
    g[r][c]='#'; acc[r][c]=-1; dwn[r][c]=-1;
    if(c>0&&g[r][c-1]!='#'){int x=checkclose(r,c-1,0,acc[r][c-1]); if(!x) ok=0;}
    if(ok&&r>0&&g[r-1][c]!='#'){int x=checkclose(r-1,c,1,dwn[r-1][c]); if(!x) ok=0;}
    if(ok){ if(!fixedc[r][c]) blacks++; int res=dfs(idx+1); if(!fixedc[r][c]) blacks--; if(res) return res; }
  } else {
    int ci=ch-'a'; int pa=(c>0&&g[r][c-1]!='#')?acc[r][c-1]:0; int pd=(r>0&&g[r-1][c]!='#')?dwn[r-1][c]:0;
    int na=tr[pa][ci], nd=tr[pd][ci]; if(!na||!nd) continue;
    g[r][c]=ch; acc[r][c]=na; dwn[r][c]=nd;
    if(!ahead(r,c,0,na)||!ahead(r,c,1,nd)){g[r][c]=0;continue;}
    if(c==N-1){int x=checkclose(r,c,0,na); if(!x) ok=0;}
    if(ok&&r==N-1){int x=checkclose(r,c,1,nd); if(!x) ok=0;}
    if(ok){int res=dfs(idx+1); if(res) return res;}
  }
  nused=nusedSave;
 }
 g[r][c]=0; return 0;
}
int main(int argc,char**argv){
 int seed=atoi(argv[1]); limit=atol(argv[2]); budget=atoi(argv[3]); int restarts=atoi(argv[6]);
 FILE*f=fopen(argv[4],"r"); char b[64]; for(int r=0;r<N;r++)for(int c=0;c<N;c++){if(fscanf(f,"%63s",b)!=1)return 1; fixedc[r][c]=b[0]=='.'?0:b[0]+32;} fclose(f);
 f=fopen(argv[5],"r"); while(fscanf(f,"%s %d %d %d",th[nth].w,&th[nth].r,&th[nth].c,&th[nth].d)==4) nth++; fclose(f);
 for(int i=0;i<nth;i++){E*e=&th[i];int L=strlen(e->w),dr=e->d,dc=1-e->d; int a=e->r-dr,bb=e->c-dc; if(a>=0&&bb>=0)fixedc[a][bb]='#'; a=e->r+dr*L;bb=e->c+dc*L; if(a<N&&bb<N)fixedc[a][bb]='#'; ins(e->w,2);}
 f=fopen("xw2.txt","r"); while(fscanf(f,"%63s",b)==1) ins(b,1); fclose(f);
 int caps=0,thl=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++){if(fixedc[r][c]=='#')caps++; else if(fixedc[r][c])thl++;}
 fprintf(stderr,"caps %d themeletters %d free %d budget %d -> max letters %d\n",caps,thl,N*N-caps-thl,budget,N*N-caps-budget);
 for(int t=0;t<restarts;t++){ srand(seed*1000+t); nodes=0; blacks=0; nused=0; memset(g,0,sizeof g);
   int res=dfs(0); if(res==1){ printf("FOUND restart %d letters %d (%.1f%%)\n",t,bestL,100.0*bestL/(N*N)); for(int r=0;r<N;r++){for(int c=0;c<N;c++)printf("%c ",bestg[r][c]=='#'?'.':bestg[r][c]-32);printf("\n");} fflush(stdout); return 0;} }
 printf("none maxidx %d\n",maxidx);
}
