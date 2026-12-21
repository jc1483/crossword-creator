sc=$1; p=$2; s=$3
[ -s ${p}_wstart.txt ] && { echo "$sc $p seed$s -> already have start"; exit; }
o=$(timeout 60 ac/exact_pat2 ${p}g.txt ${p}_theme.txt ${p}_dict.txt 97 1 300000 100000 $s 23 2>/dev/null)
first=$(echo "$o" | head -1)
if [ "$first" = "PATTERN" ]; then echo "$o" | sed -n 2,22p > ${p}_wstart.txt; fi
echo "$sc $p seed$s -> ${first:-none in 60s}"
