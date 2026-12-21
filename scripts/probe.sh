p=$1
o=$(timeout 2 ac/exact_pat2 ${p}g.txt ${p}_theme.txt ${p}_dict.txt 97 1 300000 100000 1 23 2>/dev/null)
if [ "$(echo "$o" | head -1)" != "PATTERN" ]; then echo "$p nostart"; exit; fi
echo "$o" | sed -n 2,22p > ${p}_pstart.txt
timeout 8 ac/patac6 ${p}g.txt ${p}_theme.txt ${p}_dict.txt 97 1000000000 10 1 3.0 ${p}_pstart.txt > ${p}_pr.txt 2>/dev/null
python3 - "$p" <<'PY'
import re,sys
p=sys.argv[1]; txt=open(p+'_pr.txt').read().split('\n'); pat=re.compile(r'^([A-Z_.] ){20}[A-Z_.] ?$')
i=[k for k,l in enumerate(txt) if l.startswith('BESTSTATE')]
open(p+'_prbest.txt','w').write('\n'.join([l for l in txt[i[-1]+1:] if pat.match(l)][:21])+'\n' if i else '')
PY
echo "$p $(ac/pateval ${p}g.txt ${p}_theme.txt ${p}_dict.txt ${p}_prbest.txt 2>/dev/null)"
