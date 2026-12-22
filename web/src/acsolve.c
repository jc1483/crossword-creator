#include "aclib.h"
int main(int argc,char**argv){ srand(argc>4?atoi(argv[4]):1);
 FILE*f=fopen(argv[1],"r"); char line[256]; N=0; while(fgets(line,sizeof line,f)){ int k=0; for(char*p=line;*p;p++){ if(*p=='#'||*p=='.'||(*p>='a'&&*p<='z')||(*p>='A'&&*p<='Z')) grid[N][k++]=(*p>='A'&&*p<='Z')?*p+32:*p; } if(k)N++; } fclose(f);
 load_dict(argv[2]); if(!setup_grid()){printf("RESULT fail_setup\n");return 0;} double ls; if(!root_ac(&ls)){printf("RESULT fail_root\n");return 0;}
 int r=solve(atof(argv[3])); printf("RESULT %s time %.2fs nodes %ld\n",r==1?"solved":r==-1?"timeout":"unsat",((double)(clock()-t0))/CLOCKS_PER_SEC,nodes); if(r==1) print_solution(stdout); return 0; }
