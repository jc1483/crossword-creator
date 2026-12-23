// fillest: estimate the number of complete fills of a grid (log2), after arc consistency.
// usage: fillest GRID DICT [iters] [solve_secs]   GRID as for acsolve ('#' black, '.' open, letters fixed)
//   solve_secs > 0: then run the fill solver and print RESULT like acsolve (to label grids for experiments)
// Prints: EST root ok|fail  e0 <sum log2 domain sizes>  e1 <independent estimate>  bp <Bethe estimate>  it <iterations>  ms <time>
//  e1 = sum_s log2|D_s| + sum_cells log2 sum_l p_s(l) p_t(l)   (first moment: words independent, crossings agree by chance)
//  bp = Bethe estimate from belief propagation between crossing slots (letter messages per cell; exact on a tree):
//       log Z = sum_s log Z_s - sum_cells log Z_c,  Z_s = sum_{w in D_s} prod_i nu_i(w_i),  Z_c = sum_l mu_{s->c}(l) mu_{t->c}(l)
// Idea 1 of the improvement plan (2026-12-23): does an estimated fill count separate fillable from unfillable clean grids?
#include "aclib.h"
#include "bpest.h"
static double now_ms(void){ return 1000.0*clock()/CLOCKS_PER_SEC; }
int main(int argc,char**argv){
 FILE*f=fopen(argv[1],"r"); char line[256]; N=0; while(fgets(line,sizeof line,f)){ int k=0; for(char*p=line;*p;p++){ if(*p=='#'||*p=='.'||(*p>='a'&&*p<='z')||(*p>='A'&&*p<='Z')) grid[N][k++]=(*p>='A'&&*p<='Z')?*p+32:*p; } if(k)N++; } fclose(f);
 load_dict(argv[2]); int iters=argc>3?atoi(argv[3]):30; double t0m=now_ms();
 if(!setup_grid()){ printf("EST root fail_setup e0 -999 e1 -999 bp -999 it 0 ms 0\n"); return 0; }
 double ls; if(!root_ac(&ls)){ printf("EST root fail e0 -999 e1 -999 bp -999 it 0 ms %.1f\n",now_ms()-t0m); return 0; }
 double e0=0; for(int s=0;s<ns;s++) e0+=log2(cnt[s]>0?cnt[s]:1);
 double e1; int it; double bp=bp_estimate(iters,&e1,&it);
 printf("EST root ok e0 %.2f e1 %.2f bp %.2f it %d ms %.1f\n",e0,e1,bp,it,now_ms()-t0m); fflush(stdout);
 if(argc>4&&atof(argv[4])>0){ if(!setup_grid()||!root_ac(&ls)){ printf("RESULT unsat\n"); return 0; }
   int r=solve(atof(argv[4])); printf("RESULT %s time %.2fs nodes %ld\n",r==1?"solved":r==-1?"timeout":"unsat",((double)(clock()-t0))/CLOCKS_PER_SEC,nodes); }
 return 0; }
