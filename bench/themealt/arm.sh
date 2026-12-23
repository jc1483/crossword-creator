#!/bin/bash
# arm.sh L TB LM TBSOFT START ARM(plain|alt) -> 6 runs x 30 s patac6 from START; prints per-run "wipe solved"
L=$1; TB=$2; LM=$3; TS=$4; ST=$5; ARM=$6; cd /tmp/r2/$L; W=$(mktemp -d); cp g.txt t.txt $W/; cp $ST $W/s.txt
D=d.txt; X=""; [ "$ARM" = alt ] && { D=dalt.txt; X="THEMEALT=/tmp/r2/$L/alt.txt"; }
ln -s /tmp/r2/$L/$D $W/d.txt; cd $W; out=""
for i in 1 2 3 4 5 6; do
  env $X LONGMAX=$LM $( [ "$TS" != 0 ] && echo TBSOFT=$TS ) WALL=30 /tmp/r2/bin/patac6 g.txt t.txt d.txt $TB 1000000000 1 $((i*17)) 3.0 s.txt > o.txt 2>/dev/null
  sv=$(grep -c '^SOLVED' o.txt); [ $sv -gt 0 ] && grep -A21 '^SOLVED' o.txt | head -22 > /tmp/i4/sol_${L}_${ARM}_$i.txt
  python3 -c "
ls=open('o.txt').read().split('\n');k=max(i for i,l in enumerate(ls) if l.startswith('BESTSTATE'));open('b.txt','w').write('\n'.join(ls[k+1:k+22])+'\n')"
  w=$(env $X LONGMAX=$LM /tmp/r2/bin/pateval g.txt t.txt d.txt b.txt | awk '{print $8}'); cc=$(grep CLEANCHECK o.txt | awk "{print \$3\"/\"\$5\"/\"\$7}"); out="$out $w/$sv(c$cc)"
done
echo "$L $ARM:$out"; rm -rf $W
