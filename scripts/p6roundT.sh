# usage: p6round.sh PREFIX START SEED SECS TAG
P=$1; S=$2; seed=$3; T=$4; tag=$5
timeout $T ac/patac6 ${P}g.txt ${P}_theme.txt ${P}_dict.txt $TB 1000000000 20 $seed ${TEMP:-3.0} $S > ${P}_$tag.txt 2> ${P}_$tag.err
if grep -q SOLVED ${P}_$tag.txt; then echo "$P $tag SOLVED"; grep -A$((GN+2)) SOLVED ${P}_$tag.txt | head -$((GN+3)); exit; fi
python3 - $P $tag $GN <<'PY'
import re,sys
p,t,n=sys.argv[1],sys.argv[2],int(sys.argv[3]); txt=open(f'{p}_{t}.txt').read().split('\n'); pat=re.compile(r'^([A-Z_.] ){%d}[A-Z_.] ?$'%(n-1))
i=[k for k,l in enumerate(txt) if l.startswith('BESTSTATE')]
open(f'{p}_{t}best.txt','w').write('\n'.join([l for l in txt[i[-1]+1:] if pat.match(l)][:n])+'\n')
PY
echo "$P $tag $(ac/pateval ${P}g.txt ${P}_theme.txt ${P}_dict.txt ${P}_${tag}best.txt) | AC-ok patterns tried: $(grep -c 'AC ok' ${P}_$tag.err)"
