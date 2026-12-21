p=$2; (cat xw6.txt; awk '{print $1}' ${p}_theme.txt) | sort -u > ${p}_dict2.txt
o=$(timeout 15 ac/runsearch12 ${p}g.txt ${p}_theme.txt ${p}_dict2.txt 97 5 300000 100000 3 2>/dev/null | head -1)
echo "$1 $p -> ${o:-undecided}"
