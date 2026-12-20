import sys
g=[l.split() for l in open(sys.argv[1]).read().strip().split('\n')];N=len(g)
common=set(open('common.txt').read().split())
entries=set("stockingstuffers stocking bluestripes goldlines goldenlines aurumlines goldhexes goldstrokes goldgeometry solidgold puregold unmixedgold solidgolden solidaurum pureaurum blueferns navyferns navyflora bluefronds navyfronds blueleaves navyleaves blueplants navyplants blueflora telescope telescopic spyglass optics exit game escape dandelion embroidery embroider needlework needlepoint stickerbook stickers stickerscenes carve carving whittling whittle chisels knives carvingtools carvingknives headset gamingheadset microphone gamingmic diamond diamondart gemart gemcoasters needlepunch punchneedle tufting sakura train trainpuzzle cherrytree cherryblossom blossom jtrain japanesetrain cherrypuzzle greenhouse plantshop woodpuzzle threedpuzzle woodenpuzzle booknook bookpuzzle woodnook puzzlenook nookpuzzle clothing halara clothes cuteclothing cuteclothes hedgehog hedge steamers steam showersteam steamy wafers cookies wafer piroulines tractor metalpuzzle metal farming farmpuzzle stitch crossstitch stitchery adhesives stickies felt felted felting feltneedle feltneedling bookshelf shelf cubbies cubes cubicles treadmill walkingpad runningpad pad".split())
A=[];D=[];inc=[];bad=[]
for d in (0,1):
  for a in range(N):
    line=[g[a][i] if d==0 else g[i][a] for i in range(N)]
    s=''.join(ch if ch!='.' else ' ' for ch in line)
    i=0
    for w in s.split():
      pass
    import re
    for m in re.finditer(r'[A-Z]+',s):
      w=m.group().lower()
      if len(w)<2: continue
      pos=(a+1,m.start()+1) if d==0 else (m.start()+1,a+1)
      if d==0 and a==3: bad.append(('row4',w))
      if w in entries and len(w)>3 or w in ('exit','game','felt','pad'): (A if d==0 else D).append((w.upper(),pos))
      elif len(w)<=3 and w in common: inc.append((w.upper(),"across" if d==0 else "down",pos))
      else: bad.append((w,pos))
print("ACROSS",A);print("DOWN",D);print("INCIDENTAL",inc);print("BAD",bad)
cells=[(r,c) for r in range(N) for c in range(N) if g[r][c]!='.']
edge=sum(1 for r,c in cells if r in(0,N-1) or c in(0,N-1)); corners=sum(1 for r,c in cells if r in(0,N-1) and c in(0,N-1))
print("edge cells",edge,"/",4*N-4,"corners",corners)
