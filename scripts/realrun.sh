sc=$1; p=$2
o=$(timeout 10 ac/exact_pat2 ${p}g.txt ${p}_theme.txt ${p}_dict.txt 97 1 300000 100000 1 23 2>/dev/null)
first=$(echo "$o" | head -1)
if [ "$first" != "PATTERN" ]; then echo "$sc $p -> start: ${first:-none in 10s}"; exit; fi
echo "$o" | sed -n 2,22p > ${p}_wstart.txt
timeout 60 ac/patac6 ${p}g.txt ${p}_theme.txt ${p}_dict.txt 97 100000000 10 1 3.0 ${p}_wstart.txt > ${p}_p6.txt 2> ${p}_p6.err
grep -q SOLVED ${p}_p6.txt && s=SOLVED || s=no
python3 - "$p" <<'PY'
import re,sys
p=sys.argv[1]; txt=open(p+'_p6.txt').read().split('\n'); pat=re.compile(r'^([A-Z_.] ){20}[A-Z_.] ?$')
i=[k for k,l in enumerate(txt) if l.startswith('BESTSTATE')]
if i: open(p+'_p6best.txt','w').write('\n'.join([l for l in txt[i[-1]+1:] if pat.match(l)][:21])+'\n')
PY
echo "$sc $p -> filled: $s | $(ac/pateval ${p}g.txt ${p}_theme.txt ${p}_dict.txt ${p}_p6best.txt 2>/dev/null) | AC-ok patterns: $(grep -c 'AC ok' ${p}_p6.err)"
