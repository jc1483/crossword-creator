// sacest GRID DICT secs [maxlet] [solve_secs]: arc consistency, then singleton arc consistency (sac.h); prints
// SAC root ok|fail result unsat|fixpoint|timeout probes N removed N ms T   and optionally the solve RESULT afterwards (idea 6 tests).
#include "aclib.h"
int main(int argc,char**argv){
 FILE*f=fopen(argv[1],"r"); char line[256]; N=0; while(fgets(line,sizeof line,f)){ int k=0; for(char*p=line;*p;p++){ if(*p=='#'||*p=='.'||(*p>='a'&&*p<='z')||(*p>='A'&&*p<='Z')) grid[N][k++]=(*p>='A'&&*p<='Z')?*p+32:*p; } if(k)N++; } fclose(f);
 load_dict(argv[2]); double secs=argc>3?atof(argv[3]):5; int maxlet=argc>4?atoi(argv[4]):0; clock_t t=clock();
 if(!setup_grid()){ printf("SAC root fail_setup\n"); return 0; } double ls; if(!root_ac(&ls)){ printf("SAC root fail\n"); return 0; }
 long pr; int rm; int r=sac_run(secs,maxlet,&pr,&rm);
 printf("SAC root ok result %s probes %ld removed %d ms %.1f\n",r==0?"unsat":r==1?"fixpoint":"timeout",pr,rm,1000.0*(clock()-t)/CLOCKS_PER_SEC); fflush(stdout);
 if(argc>5&&atof(argv[5])>0&&r!=0){ int q=solve(atof(argv[5])); printf("RESULT %s time %.2fs nodes %ld\n",q==1?"solved":q==-1?"timeout":"unsat",((double)(clock()-t0))/CLOCKS_PER_SEC,nodes); }
 return 0; }
