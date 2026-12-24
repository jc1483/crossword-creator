#!/bin/bash
f=$1; o=$(WEAKMAX=3 LONGMAX=11 /tmp/r23/acsolve2 tq/$f d.txt 20 3); r=$(echo "$o"|head -1); echo "$f $r"; [[ $r == *solved* ]] && echo "$o" > tq/SOL_$f
