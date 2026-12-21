p=$2; timeout 90 ac/patac4 ${p}g.txt ${p}_theme.txt ${p}_dict2.txt 97 100000000 10 5 3.0 > ${p}_A.txt 2> ${p}_A.err
echo "$1 $p -> $(grep -c 'AC ok' ${p}_A.err) AC-ok patterns, solved: $(grep -c SOLVED ${p}_A.txt), $(grep BESTSTATE ${p}_A.txt) | $(tail -n 1 ${p}_A.err)"
