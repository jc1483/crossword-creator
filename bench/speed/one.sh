#!/bin/bash
cd /tmp/ud/L$2 && echo "$(basename $3) $(env LONGMAX=11 WEAKMAX=3 $1 $3 d.txt 1 1 | head -1 | awk '{print $2}')"
