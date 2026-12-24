#!/bin/bash
# $1 layout dir, $2 grid file (relative to /tmp/ud): SAC with SECS cap and MAXLET, at the run's settings
L=$1; G=$2; cd /tmp/ud/$L && echo "$L $G $(env LONGMAX=11 WEAKMAX=3 timeout 120 /tmp/ud/sacest ../$G d.txt ${SECS:-10} ${MAXLET:-0} | tr '\n' ' ')"
