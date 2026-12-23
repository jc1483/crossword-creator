#!/bin/bash
# bench.sh BIN: each grid in set.txt, 5 s limit, prints layout, grid, result, time, nodes
BIN=$1
while read L G; do r=$(cd /tmp/ud/L$L && env LONGMAX=11 WEAKMAX=3 $BIN $G d.txt 5 1 | head -1); echo "$(basename $G) $r"; done < /tmp/sp/set.txt
