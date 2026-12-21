sc=$1; p=$2
o=$(timeout 10 ac/exact_pat2 ${p}g.txt ${p}_theme.txt ${p}_dict.txt ${TB:-97} 1 300000 100000 1 23 2>/dev/null)
if [ "$(echo "$o" | head -1)" != "PATTERN" ]; then echo "$sc $p nostart"; exit; fi
echo "$o" | sed -n 2,$((${GN:-21}+1))p > ${p}_wstart.txt
timeout 30 ac/patac6 ${p}g.txt ${p}_theme.txt ${p}_dict.txt ${TB:-97} 1000000000 10 1 3.0 ${p}_wstart.txt > ${p}_rk.txt 2>/dev/null
grep -q SOLVED ${p}_rk.txt && echo "$sc $p SOLVED" && exit
python3 - "$p" <<'PY'
import re,sys
p=sys.argv[1]; txt=open(p+'_rk.txt').read().split('\n'); pat=re.compile(r'^([A-Z_.] ){%d}[A-Z_.] ?$' % (int(__import__('os').environ.get('GN','21'))-1))
i=[k for k,l in enumerate(txt) if l.startswith('BESTSTATE')]
if i: open(p+'_rkbest.txt','w').write('\n'.join([l for l in txt[i[-1]+1:] if pat.match(l)][:int(__import__('os').environ.get('GN','21'))])+'\n')
PY
echo "$sc $p $(ac/pateval ${p}g.txt ${p}_theme.txt ${p}_dict.txt ${p}_rkbest.txt 2>/dev/null)"
