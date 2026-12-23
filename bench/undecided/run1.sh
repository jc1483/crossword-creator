#!/bin/bash
# one 60 s black-square search per layout at the run's settings, every clean grid and its 1 s check result dumped
L=$1; cd /tmp/ud/L$L && rm -f clean.txt
env WALL=60 LONGMAX=11 WEAKMAX=3 TBSOFT=123 NOSTOP=1 CLEANDUMP=clean.txt /tmp/ud/patac6 g.txt t.txt d.txt 126 1000000000 1 $((L*7+1)) 3.0 s.txt > out.txt 2> err.txt
echo "L$L $(grep CLEANCHECK out.txt) $(grep -c '^CLEAN' clean.txt 2>/dev/null)"
