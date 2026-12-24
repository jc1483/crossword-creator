#!/bin/bash
# $1 layout number, $2 SAC 0/1: 60 s black-square search at run 16:15's settings, same seed for both arms
L=$1; S=$2; cd /tmp/ud/L$L
env SAC=$S WALL=60 LONGMAX=11 WEAKMAX=3 TBSOFT=123 NOSTOP=1 /tmp/ud/patac6sac g.txt t.txt d.txt 126 1000000000 1 $((L*7+1)) 3.0 s.txt > ab$S.out 2> ab$S.err
echo "L$L SAC=$S $(grep CLEANCHECK ab$S.out) $(grep ITERS ab$S.err) best $(grep 'it .* cost' ab$S.err | tail -1 | sed 's/.*wipeouts/wipeouts/')"
