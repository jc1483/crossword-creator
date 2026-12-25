#include "aclib.h"
int main(int argc,char**argv){ srand(argc>4?atoi(argv[4]):1);
 FILE*f=fopen(argv[1],"r"); if(!f){ printf("RESULT error grid file missing\n"); return 3; } char line[1024]; N=0; int W0=-1; while(fgets(line,sizeof line,f)){ int k=0; for(char*p=line;*p;p++){ if(*p=='#'||*p=='.'||(*p>='a'&&*p<='z')||(*p>='A'&&*p<='Z')){ if(N>=MAXN||k>=MAXN){ printf("RESULT error grid larger than %dx%d\n",MAXN,MAXN); return 3; } grid[N][k++]=(*p>='A'&&*p<='Z')?*p+32:*p; } } if(k){ if(W0<0) W0=k; if(k!=W0){ printf("RESULT error grid rows differ in length\n"); return 3; } N++; } } fclose(f);
 if(N<3||W0!=N){ printf("RESULT error the grid is not square (%d rows of %d)\n",N,W0); return 3; }
 load_dict(argv[2]); if(!setup_grid()){printf("RESULT fail_setup\n");return 0;} double ls; if(!root_ac(&ls)){printf("RESULT fail_root\n");return 0;}
 int r=solve(atof(argv[3])); printf("RESULT %s time %.2fs nodes %ld\n",r==1?"solved":r==-1?"timeout":"unsat",((double)(clock()-t0))/CLOCKS_PER_SEC,nodes); if(r==1) print_solution(stdout); return 0; }
