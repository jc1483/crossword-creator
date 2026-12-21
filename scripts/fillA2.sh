p=$2
timeout 10 ac/exact_pat ${p}g.txt ${p}_theme.txt none 97 1 3000000 3 1 23 2>/dev/null > ${p}_sp.txt
if ! grep -q "^FEASIBLE" ${p}_sp.txt; then echo "$1 $p -> no structural pattern found in 10s"; exit; fi
tail -21 ${p}_sp.txt > ${p}_start.txt
timeout 90 ac/patac5 ${p}g.txt ${p}_theme.txt ${p}_dict2.txt 97 100000000 10 5 3.0 ${p}_start.txt > ${p}_A2.txt 2> ${p}_A2.err
echo "$1 $p -> AC-ok patterns: $(grep -c 'AC ok' ${p}_A2.err), solved: $(grep -c SOLVED ${p}_A2.txt) | $(grep BESTSTATE ${p}_A2.txt) | $(tail -n 1 ${p}_A2.err)"
