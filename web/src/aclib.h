// acfill: crossword filler with bitset domains, AC-3 propagation (priority by domain size),
// cell-level branching with sum-of-crossing-domain-products (SoCDP), trail-based undo.
// Input grid: '#' black, '.' empty, letters fixed (case-insensitive). Every run >=2 is a slot.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <time.h>
#ifndef LUBYU
#define LUBYU 300
#endif
#define MAXN 25
#define MAXS 400
#define MAXL 25
int N; char grid[MAXN][MAXN];
char wild[MAXN][MAXN]; char sdrop[MAXS]; long sheat[MAXS];   // sheat: how often each slot ran out of words during search   // optional: cells the search leaves open; slots that constrain nothing
// dictionary
char **W; int nw;
// weak-word budget: words marked with a trailing '*' in the word list score below the chosen minimum; at most WEAKMAX of them
// may appear in a fill (env WEAKMAX; 0 = weak words are not loaded at all, exactly as before)
int WEAKMAX=0; char *wkW; uint64_t *strongb[MAXL+1];
int lwn[MAXL+1]; int *lw[MAXL+1]; int nbk[MAXL+1]; uint64_t *bits[MAXL+1][MAXL][26];
unsigned short *nzk[MAXL+1][MAXL][26]; int nzn[MAXL+1][MAXL][26];   // chunks where bits[L][i][l] is nonzero
// slots
typedef struct{int r,c,d,L; int cr[MAXL],cc[MAXL]; int xs[MAXL], xp[MAXL]; int kind, nb, nwd; uint64_t *(*bt)[26];}Slot; Slot sl[MAXS]; int ns;
int slotAt[MAXN][MAXN][2], posAt[MAXN][MAXN][2];
uint64_t *dom[MAXS]; int cnt[MAXS];
uint64_t sver[MAXS], gver=1, lmv[MAXS][MAXL]; int lmc[MAXS][MAXL];   // letmask cache (64-bit versions: a 32-bit counter can wrap within an hour of search)
#define BUMP(s) (sver[s]=++gver)
static char cwok[MAXS];   // compact word list valid (see cwlist); cleared when a domain grows back
#define cwinval(s) (cwok[s]=0)
#define MAXCW 4096
int ubm[MAXS][MAXL];   // letters that may still occur at each position (domains only shrink until the next undo)
// trail
typedef struct{int s; uint64_t *save; int cnt;}Tr; Tr *trail; int ntr, captr; int *stamp; int level;
static int popc(uint64_t*b,int nb){int n=0;for(int k=0;k<nb;k++)n+=__builtin_popcountll(b[k]);return n;}
void save(int s){ if(stamp[s]==level) return; if(ntr==captr){captr*=2; trail=realloc(trail,sizeof(Tr)*captr);} int nb=sl[s].nb; trail[ntr].s=s; trail[ntr].cnt=cnt[s]; trail[ntr].save=malloc(8*nb); memcpy(trail[ntr].save,dom[s],8*nb); ntr++; stamp[s]=level; }
int *stampstack; 
void undo_to(int mark){ while(ntr>mark){ntr--; int s=trail[ntr].s; cwinval(s); memcpy(dom[s],trail[ntr].save,8*sl[s].nb); cnt[s]=trail[ntr].cnt; BUMP(s); for(int i=0;i<sl[s].L;i++) ubm[s][i]=0x3ffffff; free(trail[ntr].save);} }
long props=0, nodes=0, backtracks=0; long nodecap=1L<<60; double tlimit; clock_t t0;
#ifndef ENUMMAX_DEF
#define ENUMMAX_DEF 300
#endif
static int enummax=-1;
unsigned short supp[MAXS][MAXL][26];   // residual supports (hints only: any index < nb is valid)
// small domains (whole-word slots): one pass over the remaining words gives the letter masks of every position at once, instead
// of scanning each absent letter's chunk list per position (profile 2026-12-23: letmask was ~60% of solve time on hard grids).
// Same masks as the per-letter scan, so search results and node counts are unchanged. Env ENUMMAX overrides the cut-off (0 = off).
// compact word list of a small domain (Orca's trick): indices of its words, kept as a superset of the domain until the next undo
// (domains only shrink in between), so refreshing it filters the old list instead of scanning every chunk
static int *cwl[MAXS]; static int cwn[MAXS]; static uint64_t cwv[MAXS];
static int *cwlist(int s){   // the exact word indices of slot s's domain (whole-word slot, cnt <= enummax)
 if(cwok[s]&&cwv[s]==sver[s]) return cwl[s];
 if(!cwl[s]) cwl[s]=malloc(sizeof(int)*(MAXCW+1));
 uint64_t*D=dom[s]; int n=0;
 if(cwok[s]){ for(int q=0;q<cwn[s];q++){ int k=cwl[s][q]; if(D[k>>6]>>(k&63)&1) cwl[s][n++]=k; } }
 else { int nb=sl[s].nb; for(int k=0;k<nb;k++){ uint64_t x=D[k]; while(x){ int b=__builtin_ctzll(x); x&=x-1; cwl[s][n++]=k*64+b; } } }
 cwn[s]=n; cwok[s]=1; cwv[s]=sver[s]; return cwl[s]; }
static int letmask_enum(int s,int i){ int L=sl[s].L,m[MAXL]; for(int p=0;p<L;p++) m[p]=0;
 int*c=cwlist(s), n=cwn[s]; for(int q=0;q<n;q++){ const char*w=W[lw[L][c[q]]]; for(int p=0;p<L;p++) m[p]|=1<<(w[p]-'a'); }
 for(int p=0;p<L;p++){ lmv[s][p]=sver[s]; lmc[s][p]=m[p]; ubm[s][p]=m[p]; } return m[i]; }
int letmask(int s,int i){ if(lmv[s][i]==sver[s]) return lmc[s][i];
 if(enummax<0){ enummax=getenv("ENUMMAX")?atoi(getenv("ENUMMAX")):ENUMMAX_DEF; if(enummax>MAXCW) enummax=MAXCW; }
 if(sl[s].kind==0&&cnt[s]<=enummax) return letmask_enum(s,i);
 int nb=sl[s].nb,m=0; uint64_t*D=dom[s]; unsigned short*sp=supp[s][i];
 int ub=ubm[s][i]; for(int l=0;l<26;l++){ if(!(ub>>l&1)) continue; uint64_t*b=sl[s].bt[i][l]; int k0=sp[l]; if(k0<nb&&(D[k0]&b[k0])){ m|=1<<l; continue; }
   if(sl[s].kind==0){ int L=sl[s].L; unsigned short*z=nzk[L][i][l]; int zn=nzn[L][i][l]; for(int q=0;q<zn;q++){ int k=z[q]; if(D[k]&b[k]){ m|=1<<l; sp[l]=(unsigned short)k; break; } } }
   else for(int k=0;k<nb;k++) if(D[k]&b[k]){ m|=1<<l; sp[l]=(unsigned short)k; break; } }
 lmv[s][i]=sver[s]; lmc[s][i]=m; ubm[s][i]=m; return m; }
// restrict slot t at pos j to letters in mask; return -1 if empty, 1 if changed, 0 no change
uint64_t tmpm[4096];
int restrict_(int t,int j,int mask){ int nb=sl[t].nb;
 if(lmv[t][j]!=sver[t]){   // no cached letter mask (e.g. right after setup): the plain way, OR of the allowed letters
   memset(tmpm,0,8*nb); for(int l=0;l<26;l++) if(mask>>l&1){uint64_t*b=sl[t].bt[j][l]; for(int k=0;k<nb;k++) tmpm[k]|=b[k];}
   int changed=0; for(int k=0;k<nb;k++){ if(dom[t][k]&~tmpm[k]){changed=1;break;} }
   if(!changed) return 0; save(t); for(int k=0;k<nb;k++) dom[t][k]&=tmpm[k]; cnt[t]=popc(dom[t],nb); BUMP(t); return cnt[t]?1:-1; }
 int cur=letmask(t,j);
 if(!(cur&~mask)) return 0;                       // nothing to remove
 int rm=cur&~mask;                                // letters to remove at position j
 if(!(cur&mask)){ save(t); memset(dom[t],0,8*nb); cnt[t]=0; BUMP(t); return -1; }
 memset(tmpm,0,8*nb);
 if(__builtin_popcount(rm)<=__builtin_popcount(cur&mask)){ for(int l=0;l<26;l++) if(rm>>l&1){uint64_t*b=sl[t].bt[j][l]; for(int k=0;k<nb;k++) tmpm[k]|=b[k];}
   save(t); for(int k=0;k<nb;k++) dom[t][k]&=~tmpm[k]; }
 else { for(int l=0;l<26;l++) if((cur&mask)>>l&1){uint64_t*b=sl[t].bt[j][l]; for(int k=0;k<nb;k++) tmpm[k]|=b[k];}
   save(t); for(int k=0;k<nb;k++) dom[t][k]&=tmpm[k]; }
 cnt[t]=popc(dom[t],nb); BUMP(t); return cnt[t]?1:-1; }
int inq[MAXS];
// slots whose remaining words are all weak (only whole-word slots count)
// cached per slot version (domains change only through BUMP), so unchanged slots are not rescanned at every propagation fixpoint
static uint64_t fwv[MAXS]; static char fwc[MAXS];
static inline int forced_weak(int s){ if(sl[s].kind||sdrop[s]||!cnt[s]) return 0; if(fwv[s]==sver[s]) return fwc[s];
 int nb=sl[s].nb,r=1; uint64_t*sb=strongb[sl[s].L]; for(int k=0;k<nb;k++) if(dom[s][k]&sb[k]){ r=0; break; } fwv[s]=sver[s]; fwc[s]=r; return r; }
// over-long fill slots: a slot longer than LONGMAX with at least one open cell counts as failing (env LONGMAX; 0 = off).
// Data from the user's runs: patterns whose longest fill slot is 16+ letters almost never get close to a fill.
int LONGMAX=0;
int is_long(int s){ if(!LONGMAX||sl[s].L<=LONGMAX) return 0; for(int i=0;i<sl[s].L;i++) if(grid[sl[s].cr[i]][sl[s].cc[i]]=='.') return 1; return 0; }
int long_excess(){ if(!LONGMAX) return 0; int n=0; for(int s=0;s<ns;s++) n+=cnt[s]>0&&!sdrop[s]&&is_long(s); return n; }   // a slot already wiped out counts once
int budget_excess(){ if(!WEAKMAX) return 0; int fw=0; for(int s=0;s<ns;s++) fw+=forced_weak(s); return fw>WEAKMAX? fw-WEAKMAX : 0; }
// after propagation: more forced-weak slots than the budget fails; exactly the budget leaves only strong words elsewhere
int budget_step(){ int fw=0; for(int s=0;s<ns;s++) fw+=forced_weak(s); if(fw>WEAKMAX) return -1; if(fw<WEAKMAX) return 0;
 int any=0; for(int s=0;s<ns;s++){ if(sl[s].kind||sdrop[s]||!cnt[s]||forced_weak(s)) continue; int nb=sl[s].nb; uint64_t*sb=strongb[sl[s].L]; int ch=0;
   for(int k=0;k<nb;k++) if(dom[s][k]&~sb[k]){ ch=1; break; } if(!ch) continue;
   save(s); for(int k=0;k<nb;k++) dom[s][k]&=sb[k]; cnt[s]=popc(dom[s],nb); BUMP(s); inq[s]=1; any=1; }
 return any; }
int propagate(int *q,int nq){ // q: initial changed slots
 for(int i=0;i<nq;i++) inq[q[i]]=1;
 again:
 while(1){ int best=-1; for(int s=0;s<ns;s++) if(inq[s]&&(best<0||cnt[s]<cnt[best])) best=s; if(best<0) break; inq[best]=0; props++;
  int s=best;
  for(int i=0;i<sl[s].L;i++){ int t=sl[s].xs[i]; if(t<0) continue; int m=letmask(s,i); int r=restrict_(t,sl[s].xp[i],m); if(r<0){ sheat[t]++; for(int u=0;u<ns;u++) inq[u]=0; return 0;} if(r>0) inq[t]=1; }
  // uniqueness: if singleton, remove that word from other same-length slots
  if(cnt[s]==1&&sl[s].kind==0){ int L=sl[s].L,nb=sl[s].nb,k=0; while(!dom[s][k])k++; uint64_t bit=dom[s][k]&-dom[s][k];
    if(!sdrop[s]) for(int u=0;u<ns;u++) if(u!=s&&!sdrop[u]&&sl[u].kind==0&&sl[u].L==L&&(dom[u][k]&bit)){ save(u); dom[u][k]&=~bit; cnt[u]--; BUMP(u); if(!cnt[u]){ sheat[u]++; for(int v=0;v<ns;v++) inq[v]=0; return 0;} inq[u]=1; } }
 }
 if(WEAKMAX){ int r=budget_step(); if(r<0){ for(int v=0;v<ns;v++) inq[v]=0; return 0; } if(r>0) goto again; }
 return 1; }
// honest weak-word scoring (user's overnight run, 2026-12-23): with the budget on, propagation keeps weak words in every slot, so a
// pattern could pass while needing dozens of weak entries (clean grids that were 19+ failing at 55+). strict_excess reruns the
// propagation with strong words only (continuing past wipeouts, on a trail level that is undone) and counts the slots that wipe out
// there but not in the budget pass; each needs a weak entry, so the ones beyond WEAKMAX count as failing. dead[s]: wiped in the budget pass.
int strict_excess(const int *dead){ if(!WEAKMAX) return 0;
 int mark=ntr; level++; int sd[MAXS], n=0;
 for(int s=0;s<ns;s++){ sd[s]=dead[s]||!cnt[s]; inq[s]=0; if(sd[s]) continue;
   if(sl[s].kind==0&&!sdrop[s]){ int nb=sl[s].nb; uint64_t*sb=strongb[sl[s].L]; int ch=0; for(int k=0;k<nb;k++) if(dom[s][k]&~sb[k]){ ch=1; break; }
     if(ch){ save(s); for(int k=0;k<nb;k++) dom[s][k]&=sb[k]; cnt[s]=popc(dom[s],nb); BUMP(s); if(!cnt[s]){ sd[s]=1; n++; continue; } }
     inq[s]=1; } }
 while(1){ int best=-1; for(int s=0;s<ns;s++) if(inq[s]&&!sd[s]&&(best<0||cnt[s]<cnt[best])) best=s; if(best<0) break; inq[best]=0;
   int s=best; for(int i=0;i<sl[s].L;i++){ int t=sl[s].xs[i]; if(t<0||sd[t]) continue; int m=letmask(s,i); int r=restrict_(t,sl[s].xp[i],m); if(r<0){ sd[t]=1; n++; } else if(r>0) inq[t]=1; } }
 for(int s=0;s<ns;s++) inq[s]=0;
 undo_to(mark); level++;
 return n>WEAKMAX? n-WEAKMAX : 0; }
#ifndef TOPK
#define TOPK 30
#endif
// small domains: counts for every position and letter in one pass, cached per slot version
static uint64_t wcv[MAXS]; static int wcc[MAXS][MAXL][26];
static void wcount_fill(int s){ int L=sl[s].L; memset(wcc[s],0,sizeof(int)*MAXL*26);
 int*c=cwlist(s), n=cwn[s]; for(int q=0;q<n;q++){ const char*w=W[lw[L][c[q]]]; for(int p=0;p<L;p++) wcc[s][p][w[p]-'a']++; }
 wcv[s]=sver[s]; }
static inline int wcount(int s,int i,int l){ if(s<0) return 1; uint64_t*D=dom[s]; uint64_t*b=sl[s].bt[i][l]; int n=0;
 if(sl[s].kind==0&&cnt[s]<=enummax){ if(wcv[s]!=sver[s]) wcount_fill(s); return wcc[s][i][l]; }
 if(sl[s].kind==0){ int L=sl[s].L; unsigned short*z=nzk[L][i][l]; int zn=nzn[L][i][l]; for(int q=0;q<zn;q++){ int k=z[q]; n+=__builtin_popcountll(D[k]&b[k]); } }
 else { int nb=sl[s].nb; for(int k=0;k<nb;k++) n+=__builtin_popcountll(D[k]&b[k]); }
 return n; }
int cellmask(int r,int c){ int m=0x3ffffff; for(int d=0;d<2;d++){int s=slotAt[r][c][d]; if(s>=0) m&=letmask(s,posAt[r][c][d]);} return m; }
int solved_flag=0;
int search(){
 nodes++;
 if(nodes>nodecap) return -2;
 if(((double)(clock()-t0))/CLOCKS_PER_SEC>tlimit) return -1;
 // pick the cell with the lowest SoCDP (sum over its letters of the product of crossing word counts). Like Orca, only the
 // TOPK undetermined cells with the longest crossings (sum of the two slot lengths) are scored, which saves most of the counting.
 int br=-1,bc=-1; double bscore=1e300; int bmask=0;
 static int cr_[MAXN*MAXN],cc_[MAXN*MAXN],ck_[MAXN*MAXN],cm_[MAXN*MAXN]; int nc_=0;
 for(int r=0;r<N;r++)for(int c=0;c<N;c++){ if(grid[r][c]=='#') continue; int a=slotAt[r][c][0],d=slotAt[r][c][1];
   int m=cellmask(r,c); if(!m) return 0; if(!(m&(m-1))) continue; // determined
   if(wild[r][c]) continue;
   cr_[nc_]=r; cc_[nc_]=c; cm_[nc_]=m; ck_[nc_]=(a>=0?sl[a].L:0)+(d>=0?sl[d].L:0); nc_++; }
 int lim=nc_; if(TOPK>0&&nc_>TOPK){ // partial selection of the TOPK largest keys
   for(int i=0;i<TOPK;i++){ int bi=i; for(int j=i+1;j<nc_;j++) if(ck_[j]>ck_[bi]) bi=j; int t;
     t=cr_[i];cr_[i]=cr_[bi];cr_[bi]=t; t=cc_[i];cc_[i]=cc_[bi];cc_[bi]=t; t=ck_[i];ck_[i]=ck_[bi];ck_[bi]=t; t=cm_[i];cm_[i]=cm_[bi];cm_[bi]=t; }
   lim=TOPK; }
 for(int q=0;q<lim;q++){ int r=cr_[q],c=cc_[q],m=cm_[q]; int a=slotAt[r][c][0],d=slotAt[r][c][1];
   double sc=0; for(int l=0;l<26;l++) if(m>>l&1){ double pa=wcount(a,posAt[r][c][0],l), pd=wcount(d,posAt[r][c][1],l); sc+=pa*pd; if(sc>=bscore) break; }
   if(sc<bscore){bscore=sc;br=r;bc=c;bmask=m;} }
 if(br<0){ solved_flag=1; return 1; }
 // value order: letters by descending product
 int lets[26],nl=0; double pr[26];
 for(int l=0;l<26;l++) if(bmask>>l&1){ double pa=1,pd=1; for(int d=0;d<2;d++){int s=slotAt[br][bc][d]; if(s<0)continue; double n=wcount(s,posAt[br][bc][d],l); if(WEAKMAX&&sl[s].kind==0){ int i2=posAt[br][bc][d],L=sl[s].L; unsigned short*z=nzk[L][i2][l]; int zn=nzn[L][i2][l]; uint64_t*b=sl[s].bt[i2][l],*sb=strongb[L]; int ns_=0; for(int q=0;q<zn;q++){ int k=z[q]; ns_+=__builtin_popcountll(dom[s][k]&b[k]&sb[k]); } n=ns_+0.05*(n-ns_); } if(d==0)pa=n; else pd=n;} pr[l]=pa*pd*(0.85+0.3*rand()/(double)RAND_MAX); lets[nl++]=l; }
 for(int i=0;i<nl;i++)for(int j=i+1;j<nl;j++) if(pr[lets[j]]>pr[lets[i]]){int t=lets[i];lets[i]=lets[j];lets[j]=t;}
 for(int i=0;i<nl;i++){ int l=lets[i]; int mark=ntr; level++; int q[2],nq=0; int ok=1;
   for(int d=0;d<2&&ok;d++){int s=slotAt[br][bc][d]; if(s<0)continue; int r=restrict_(s,posAt[br][bc][d],1<<l); if(r<0) ok=0; else if(r>0) q[nq++]=s;}
   if(ok) ok=propagate(q,nq);
   if(ok){ int res=search(); if(res==1||res==-1||res==-2) return res; }
   undo_to(mark); level++; backtracks++;
 }
 return 0; }

void load_dict(const char*fn){ W=malloc(sizeof(char*)*600000); wkW=calloc(600000,1); { const char*e=getenv("WEAKMAX"); WEAKMAX=e?atoi(e):0; e=getenv("LONGMAX"); LONGMAX=e?atoi(e):0; }
 FILE*f=fopen(fn,"r"); char b[64]; while(fscanf(f,"%63s",b)==1){int L=strlen(b); int weak=0; if(L&&b[L-1]=='*'){ if(!WEAKMAX) continue; b[--L]=0; weak=1; }
   if(L<2||L>MAXL||L>N) continue; if(nw>=600000) break; wkW[nw]=weak; W[nw++]=strdup(b);} fclose(f);
 for(int i=0;i<nw;i++) lwn[strlen(W[i])]++;
 for(int L=2;L<=MAXL;L++){ lw[L]=malloc(sizeof(int)*(lwn[L]+1)); nbk[L]=(lwn[L]+63)/64; if(!nbk[L]) nbk[L]=1; for(int i=0;i<L;i++)for(int c=0;c<26;c++) bits[L][i][c]=calloc(nbk[L],8); lwn[L]=0; }
 for(int L=2;L<=MAXL;L++) strongb[L]=calloc(nbk[L],8);
 for(int i=0;i<nw;i++){int L=strlen(W[i]); int k=lwn[L]++; lw[L][k]=i; for(int j=0;j<L;j++) bits[L][j][W[i][j]-'a'][k/64]|=1ULL<<(k%64); if(!wkW[i]) strongb[L][k/64]|=1ULL<<(k%64);}
 for(int L=2;L<=MAXL;L++) for(int i=0;i<L;i++) for(int c=0;c<26;c++){ int n=0; for(int k=0;k<nbk[L];k++) n+=bits[L][i][c][k]!=0; nzk[L][i][c]=malloc(sizeof(unsigned short)*(n+1)); nzn[L][i][c]=0; for(int k=0;k<nbk[L];k++) if(bits[L][i][c][k]) nzk[L][i][c][nzn[L][i][c]++]=(unsigned short)k; } }
int dom_alloc=0;
// a slot's starting domain: every word of its table that matches the fixed letters in grid[][]
int init_dom(int s){ int L=sl[s].L,nb=sl[s].nb,nwd=sl[s].nwd; cwinval(s); for(int k=0;k<nb;k++) dom[s][k]=~0ULL; if(nwd%64) dom[s][nb-1]=(1ULL<<(nwd%64))-1; if(!nwd) dom[s][0]=0;
 for(int i=0;i<L;i++){ char ch=grid[sl[s].cr[i]][sl[s].cc[i]]; if(ch>='a'&&ch<='z') for(int k=0;k<nb;k++) dom[s][k]&=sl[s].bt[i][ch-'a'][k]; }
 cnt[s]=popc(dom[s],nb); BUMP(s); for(int i=0;i<L;i++) ubm[s][i]=0x3ffffff; return cnt[s]>0; }
// idea 4, theme alternates in the fill (env THEMEALT=file): lines "O r c" = a theme square the fill may change (its letter is
// dropped), "S r c d w1 w2 ..." = the slot starting at (r,c) in direction d (0 across) may only take these words (same length).
// Without THEMEALT nothing changes.
static int ta_loaded=0, ta_ns=0; static unsigned char ta_open[MAXN][MAXN];
typedef struct{ int r,c,d,L,n; int k[48]; } TAslot; static TAslot ta_s[64];
static void ta_load(){ ta_loaded=1; const char*fn=getenv("THEMEALT"); if(!fn) return; FILE*f=fopen(fn,"r"); if(!f) return; char line[4096];
 while(fgets(line,sizeof line,f)){ char*p=line; while(*p==' ') p++;
  if(p[0]=='O'){ int r,c; if(sscanf(p+1,"%d %d",&r,&c)==2&&r>=0&&c>=0&&r<MAXN&&c<MAXN) ta_open[r][c]=1; }
  else if(p[0]=='S'&&ta_ns<64){ TAslot*T=&ta_s[ta_ns]; int nch=0; if(sscanf(p+1,"%d %d %d%n",&T->r,&T->c,&T->d,&nch)<3) continue; p+=1+nch; T->n=0; T->L=0;
    char w[64]; int m; while(sscanf(p," %63[a-z]%n",w,&m)==1){ p+=m; int L=strlen(w); if(L>MAXL||T->n>=48) continue; if(!T->L) T->L=L; if(L!=T->L) continue;
      for(int k=0;k<lwn[L];k++) if(!strcmp(W[lw[L][k]],w)){ T->k[T->n++]=k; break; } }
    if(T->n) ta_ns++; } }
 fclose(f); }
// open the theme squares, but only those whose alternates slot is a whole run in this pattern (black square or edge at both ends):
// in a longer run the slot would not be restricted to family words, so the theme letters there stay fixed (code review 2026-12-23)
static void ta_open_squares(void){ static char ok[64];
 for(int t=0;t<ta_ns;t++){ TAslot*T=&ta_s[t]; int dr=T->d, dc=1-T->d, r0=T->r-dr, c0=T->c-dc, r1=T->r+dr*T->L, c1=T->c+dc*T->L; ok[t]=1;
   if(r0>=0&&c0>=0&&grid[r0][c0]!='#') ok[t]=0; if(r1<N&&c1<N&&grid[r1][c1]!='#') ok[t]=0;
   for(int i=0;i<T->L;i++){ int r=T->r+dr*i, c=T->c+dc*i; if(r>=N||c>=N||grid[r][c]=='#') ok[t]=0; } }
 for(int r=0;r<N;r++)for(int c=0;c<N;c++){ if(!ta_open[r][c]||grid[r][c]=='#') continue; int cov=0, bad=0;
   for(int t=0;t<ta_ns;t++){ TAslot*T=&ta_s[t]; int dr=T->d, i=dr?r-T->r:c-T->c; if((dr?c!=T->c:r!=T->r)||i<0||i>=T->L) continue; if(ok[t]) cov=1; else bad=1; }
   if(cov&&!bad) grid[r][c]='.'; } }
static int ta_apply(){ static uint64_t m[4096]; int ok=1;
 for(int t=0;t<ta_ns;t++){ TAslot*T=&ta_s[t]; int s=slotAt[T->r][T->c][T->d]; if(s<0||sl[s].r!=T->r||sl[s].c!=T->c||sl[s].L!=T->L||sl[s].kind) continue;
   int nb=sl[s].nb; memset(m,0,8*nb); for(int i=0;i<T->n;i++) m[T->k[i]/64]|=1ULL<<(T->k[i]%64);
   for(int k=0;k<nb;k++) dom[s][k]&=m[k]; cnt[s]=popc(dom[s],nb); BUMP(s); if(!cnt[s]) ok=0; }
 return ok; }
// fill polishing (env SLOTMIN=file, 2026-12-23): lines "r c d n" = the slot starting at (r,c) in direction d may only take the first n
// words of its length's table (the caller sorts the dictionary by score, best first, so n = words at or above the slot's minimum).
// Without SLOTMIN nothing changes.
static int sm_apply(void){ const char*fn=getenv("SLOTMIN"); if(!fn) return 1; FILE*f=fopen(fn,"r"); if(!f) return 1; int r,c,d,n,ok=1;
 while(fscanf(f,"%d %d %d %d",&r,&c,&d,&n)==4){ if(r<0||c<0||r>=N||c>=N||d<0||d>1) continue; int s=slotAt[r][c][d]; if(s<0||sl[s].r!=r||sl[s].c!=c||sl[s].kind) continue;
   int nb=sl[s].nb; if(n<0) n=0; for(int k=0;k<nb;k++){ int lo=k*64; if(lo>=n) dom[s][k]=0; else if(n-lo<64) dom[s][k]&=(1ULL<<(n-lo))-1; }
   cnt[s]=popc(dom[s],nb); BUMP(s); if(!cnt[s]) ok=0; }
 fclose(f); return ok; }
// core mode (env CORE="r0,c0,r1,c1", idea 3 full build, 2026-12-23): only slots with a square inside the window count; squares outside
// are wild (never branched on) and slots without a window square are dropped (unlinked, never fail), so a search or fill check sees
// just the core and its edge-crossing slots at full length (the black squares outside stay as given). Without CORE nothing changes.
static int core_st=-1, core_r0, core_c0, core_r1, core_c1;
static int core_on(void){ if(core_st<0){ const char*e=getenv("CORE"); core_st=e&&sscanf(e,"%d,%d,%d,%d",&core_r0,&core_c0,&core_r1,&core_c1)==4; } return core_st; }
#define IN_CORE(r,c) ((r)>=core_r0&&(r)<=core_r1&&(c)>=core_c0&&(c)<=core_c1)
// build slots + domains from grid[][]; returns 0 if some slot has no words initially
int setup_grid(){
 if(!ta_loaded) ta_load();
 if(ta_ns) ta_open_squares();
 while(ntr>0){ntr--; free(trail[ntr].save);} level=0; if(stamp) memset(stamp,-1,sizeof(int)*MAXS);
 memset(slotAt,-1,sizeof slotAt); ns=0; memset(sdrop,0,sizeof sdrop); memset(sheat,0,sizeof sheat);
 for(int d=0;d<2;d++)for(int a=0;a<N;a++){int bb=0; while(bb<N){int r=d?bb:a,c=d?a:bb; if(grid[r][c]=='#'){bb++;continue;} int s0=bb; while(bb<N&&grid[d?bb:a][d?a:bb]!='#') bb++; int L=bb-s0; if(L<2) continue;
   Slot*S=&sl[ns]; S->kind=0; S->nb=nbk[L]; S->nwd=lwn[L]; S->bt=bits[L]; S->r=d?s0:a; S->c=d?a:s0; S->d=d; S->L=L; for(int i=0;i<L;i++){S->cr[i]=S->r+d*i; S->cc[i]=S->c+(1-d)*i; slotAt[S->cr[i]][S->cc[i]][d]=ns; posAt[S->cr[i]][S->cc[i]][d]=i;} ns++; }}
 for(int s=0;s<ns;s++) for(int i=0;i<sl[s].L;i++){ int o=slotAt[sl[s].cr[i]][sl[s].cc[i]][1-sl[s].d]; sl[s].xs[i]=o; sl[s].xp[i]=o>=0?posAt[sl[s].cr[i]][sl[s].cc[i]][1-sl[s].d]:0; }
 if(core_on()){ for(int r=0;r<N;r++)for(int c=0;c<N;c++) wild[r][c]=!IN_CORE(r,c);
   for(int s=0;s<ns;s++){ int in=0; for(int i=0;i<sl[s].L;i++) if(IN_CORE(sl[s].cr[i],sl[s].cc[i])) in=1; if(in) continue;
     sdrop[s]=1; for(int i=0;i<sl[s].L;i++){ int r=sl[s].cr[i],c=sl[s].cc[i]; slotAt[r][c][sl[s].d]=-1; int t=sl[s].xs[i]; if(t>=0) sl[t].xs[sl[s].xp[i]]=-1; sl[s].xs[i]=-1; } } }
 if(!dom_alloc){ for(int s=0;s<MAXS;s++) dom[s]=malloc(8*4096); stamp=calloc(MAXS,sizeof(int)); captr=1024; trail=malloc(sizeof(Tr)*captr); dom_alloc=1; }
 memset(stamp,0,sizeof(int)*MAXS); ntr=0; level=1;
 int ok=1;
 for(int s=0;s<ns;s++) if(!init_dom(s)&&!sdrop[s]) ok=0;
 if(ta_ns&&!ta_apply()) ok=0;
 if(!sm_apply()) ok=0;
 return ok; }
int root_ac(double*logsum){ int q[MAXS]; for(int s=0;s<ns;s++) q[s]=s; int ok=propagate(q,ns); double ls=0; for(int s=0;s<ns;s++) ls+=cnt[s]>0?__builtin_log(cnt[s]):-50; if(logsum)*logsum=ls; return ok; }

long luby(int i){ int k=1; while(((1L<<k)-1)<i) k++; if(i==(1L<<k)-1) return 1L<<(k-1); return luby(i-(1L<<(k-1))+1); }
#include "sac.h"
// solve() first runs singleton arc consistency (env SAC, default 1; SACSECS cap, default 0.5 s, at most half the budget; only squares with
// at most SACMAX (20) letters, which skips open areas where it finds nothing): it proves
// most clean-but-unfillable grids unfillable in milliseconds (idea 6, 2026-12-23) and leaves smaller domains for the search otherwise
int solve(double secs){ tlimit=secs; t0=clock(); long tot=0;
 { static int sac_on=-1, sac_max=20; static double sac_cap=0.5; if(sac_on<0){ const char*e=getenv("SAC"); sac_on=!e||atoi(e)!=0; e=getenv("SACSECS"); if(e) sac_cap=atof(e); e=getenv("SACMAX"); if(e) sac_max=atoi(e); }
   if(sac_on){ long pr; int rm; double cap=sac_cap<secs*0.5?sac_cap:secs*0.5; int r=sac_run(cap,sac_max,&pr,&rm); sac_last=r; if(r==0){ nodes=0; return 0; } } }
 int mark=ntr; int lv=level;
 for(int rs=0;;rs++){ long cap=LUBYU*luby(rs+1); nodecap=cap; nodes=0; backtracks=0; solved_flag=0; int r=search(); tot+=nodes; if(r==1){nodes=tot;return 1;} undo_to(mark); level=lv+1+rs;
   if(((double)(clock()-t0))/CLOCKS_PER_SEC>tlimit){nodes=tot;return -1;} if(r==0 && nodes<cap){nodes=tot;return 0;} } }
void print_solution(FILE*o){ for(int r=0;r<N;r++){ for(int c=0;c<N;c++){ char ch=grid[r][c]; if(ch=='#'){fputc('.',o);fputc(' ',o);continue;} int m=cellmask(r,c); fputc('A'+__builtin_ctz(m),o); fputc(' ',o);} fputc('\n',o);} }
