// Word-aware line propagation (nonogram-style), shared by exact4 and exact_pat2. Needs N, capm, fixedc, okA, okD (okA[r][s][e]:
// row r cols s..e can be one run: 3+ long, no cap inside, not next to a theme letter, some word fits, and not over LONGMAX).
// Each line is solved over boundary positions: a cell is black, or a valid run starts there and is followed by a black cell or
// the edge. Cells white (black) in every valid line become forced; repeat until nothing changes. Returns 0 if some line has no
// valid solution (no black-square pattern can exist), else fills lpf[r][c] (0 open, 1 forced white, 2 forced black).
unsigned char lpf[MAXN][MAXN];
static int lp_ok(int d,int a,int s,int e){ return d? okD[a][s][e] : okA[a][s][e]; }
static int lp_line(int d,int a,unsigned char*cl,unsigned char*cb,unsigned char*cw){
 unsigned char F[MAXN+2],G[MAXN+2]; memset(F,0,sizeof F); memset(G,0,sizeof G); F[0]=1;
 for(int i=0;i<N;i++){ if(!F[i]) continue;
  if(cl[i]!=1) F[i+1]=1;
  for(int e=i;e<N&&cl[e]!=2;e++){ if(e<i+2) continue; if(e+1<N&&cl[e+1]==1) continue; if(!lp_ok(d,a,i,e)) continue; F[e+1<N?e+2:N]=1; } }
 if(!F[N]) return 0;
 G[N]=1;
 for(int i=N-1;i>=0;i--){
  if(cl[i]!=1&&G[i+1]) G[i]=1;
  for(int e=i;e<N&&cl[e]!=2&&!G[i];e++){ if(e<i+2) continue; if(e+1<N&&cl[e+1]==1) continue; if(!lp_ok(d,a,i,e)) continue; if(G[e+1<N?e+2:N]) G[i]=1; } }
 memset(cb,0,N); memset(cw,0,N);
 for(int i=0;i<N;i++){ if(!F[i]) continue;
  if(cl[i]!=1&&G[i+1]) cb[i]=1;
  for(int e=i;e<N&&cl[e]!=2;e++){ if(e<i+2) continue; if(e+1<N&&cl[e+1]==1) continue; if(!lp_ok(d,a,i,e)) continue;
   if(G[e+1<N?e+2:N]){ for(int k=i;k<=e;k++) cw[k]=1; if(e+1<N) cb[e+1]=1; } } }
 return 1; }
int line_propagate(int tbt){
 for(int r=0;r<N;r++)for(int c=0;c<N;c++) lpf[r][c]=capm[r][c]?2:(fixedc[r][c]?1:0);
 unsigned char cl[MAXN],cb[MAXN],cw[MAXN]; int changed=1;
 while(changed){ changed=0;
  for(int d=0;d<2;d++)for(int a=0;a<N;a++){ for(int b=0;b<N;b++) cl[b]=d?lpf[b][a]:lpf[a][b];
   if(!lp_line(d,a,cl,cb,cw)) return 0;
   for(int b=0;b<N;b++) if(cl[b]==0){ if(!cb[b]&&!cw[b]) return 0; if(!cb[b]||!cw[b]){ unsigned char v=cb[b]?2:1; if(d) lpf[b][a]=v; else lpf[a][b]=v; changed=1; } } } }
 int nb=0; for(int r=0;r<N;r++)for(int c=0;c<N;c++) nb+=lpf[r][c]==2; if(tbt>0&&nb>tbt) return 0;   // more forced blacks than allowed
 return 1; }
