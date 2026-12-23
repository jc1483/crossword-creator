#!/bin/bash
# $1 layout, $2 grid file: 30 s solve with the run's dictionary + belief-propagation estimate
L=$1; G=$2; cd /tmp/ud
out=$(cd L$L && env LONGMAX=11 WEAKMAX=3 timeout 330 /tmp/ud/fillest ../$G d.txt 30 ${SECS:-30} 2>/dev/null | tr '\n' ' ')
echo "$L $G $out"
