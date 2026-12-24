#!/bin/bash
S=$1; rm -f clean_$S.txt
env WALL=150 LONGMAX=11 WEAKMAX=3 TBSOFT=94 XBW=4 NOSTOP=1 CLEANDUMP=clean_$S.txt ./patac6 g.txt t.txt d.txt 95 1000000000 2 $S 2.0 s3.txt > out_$S.txt 2> err_$S.txt
echo "seed $S: $(grep CLEANCHECK out_$S.txt) clean-dump $(grep -c '^CLEAN' clean_$S.txt 2>/dev/null)"
