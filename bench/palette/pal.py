import numpy as np, itertools, random, math, json, sys
def s2l(c): c=np.asarray(c,float)/255; return np.where(c<=0.04045,c/12.92,((c+0.055)/1.055)**2.4)
def l2s(c): c=np.clip(c,0,1); return np.round(255*np.where(c<=0.0031308,12.92*c,1.055*c**(1/2.4)-0.055))
def lum(rgb): l=s2l(rgb); return 0.2126*l[0]+0.7152*l[1]+0.0722*l[2]
def cr(a,b): a,b=lum(a),lum(b); return (max(a,b)+0.05)/(min(a,b)+0.05)
def oklch2rgb(L,C,h):
    a=C*math.cos(math.radians(h)); b=C*math.sin(math.radians(h))
    l_=L+0.3963377774*a+0.2158037573*b; m_=L-0.1055613458*a-0.0638541728*b; s_=L-0.0894841775*a-1.2914855480*b
    l,m,s=l_**3,m_**3,s_**3
    r=4.0767416621*l-3.3077115913*m+0.2309699292*s; g=-1.2684380046*l+2.6097574011*m-0.3413193965*s; bb=-0.0041960863*l-0.7034186147*m+1.7076147010*s
    lin=np.array([r,g,bb])
    if (lin<-1e-4).any() or (lin>1+1e-4).any(): return None
    return l2s(lin)
def lab(rgb):
    l=s2l(rgb); M=np.array([[0.4124564,0.3575761,0.1804375],[0.2126729,0.7151522,0.0721750],[0.0193339,0.1191920,0.9503041]])
    x,y,z=M@l; xn,yn,zn=0.95047,1.0,1.08883
    f=lambda t: t**(1/3) if t>0.008856 else 7.787*t+16/116
    fx,fy,fz=f(x/xn),f(y/yn),f(z/zn); return np.array([116*fy-16,500*(fx-fy),200*(fy-fz)])
def de2000(c1,c2):
    L1,a1,b1=lab(c1); L2,a2,b2=lab(c2)
    C1=math.hypot(a1,b1); C2=math.hypot(a2,b2); Cb=(C1+C2)/2; G=0.5*(1-math.sqrt(Cb**7/(Cb**7+25**7)))
    a1p,a2p=(1+G)*a1,(1+G)*a2; C1p,C2p=math.hypot(a1p,b1),math.hypot(a2p,b2)
    h1p=math.degrees(math.atan2(b1,a1p))%360; h2p=math.degrees(math.atan2(b2,a2p))%360
    dLp=L2-L1; dCp=C2p-C1p
    if C1p*C2p==0: dhp=0
    else:
        dhp=h2p-h1p
        if dhp>180: dhp-=360
        elif dhp<-180: dhp+=360
    dHp=2*math.sqrt(C1p*C2p)*math.sin(math.radians(dhp/2))
    Lbp=(L1+L2)/2; Cbp=(C1p+C2p)/2
    if C1p*C2p==0: hbp=h1p+h2p
    elif abs(h1p-h2p)<=180: hbp=(h1p+h2p)/2
    elif h1p+h2p<360: hbp=(h1p+h2p+360)/2
    else: hbp=(h1p+h2p-360)/2
    T=1-0.17*math.cos(math.radians(hbp-30))+0.24*math.cos(math.radians(2*hbp))+0.32*math.cos(math.radians(3*hbp+6))-0.20*math.cos(math.radians(4*hbp-63))
    dth=30*math.exp(-((hbp-275)/25)**2); RC=2*math.sqrt(Cbp**7/(Cbp**7+25**7))
    SL=1+0.015*(Lbp-50)**2/math.sqrt(20+(Lbp-50)**2); SC=1+0.045*Cbp; SH=1+0.015*Cbp*T; RT=-math.sin(math.radians(2*dth))*RC
    return math.sqrt((dLp/SL)**2+(dCp/SC)**2+(dHp/SH)**2+RT*(dCp/SC)*(dHp/SH))
# Machado et al. 2009, severity 1.0 (linear RGB)
CVD={'deuteranopia':np.array([[0.367322,0.860646,-0.227968],[0.280085,0.672501,0.047413],[-0.011820,0.042940,0.968881]]),
     'protanopia':np.array([[0.152286,1.052583,-0.204868],[0.114503,0.786281,0.099216],[-0.003882,-0.048116,1.051998]]),
     'tritanopia':np.array([[1.255528,-0.076749,-0.178779],[-0.078411,0.930809,0.147602],[0.004733,0.691367,0.303900]])}
def sim(rgb,k): return rgb if k=='normal' else l2s(CVD[k]@s2l(rgb))
W=np.array([255.,255,255]); B=np.array([0.,0,0])
def tint(rgb,a): return np.round(255-(255-rgb)*a)
def over(fg,bg,a=0.7): return np.round(fg*a+bg*(1-a))
def evaluate(cols,a):
    names=list(cols); rgb={n:np.array(cols[n],float) for n in names}
    tints={n:tint(rgb[n],a) for n in names}; lines={n:over(rgb[n],W) for n in names}
    # black text contrast: on tint, on lines over white, on lines over any tint
    minc=min([cr(B,tints[n]) for n in names]+[cr(B,lines[n]) for n in names]+[cr(B,over(rgb[n],tints[m])) for n in names for m in names])
    worst=(1e9,None)
    for k in ['normal','deuteranopia','protanopia','tritanopia']:
        for (x,y) in itertools.combinations(names,2):
            for kind,src in (('solid',tints),('texture',lines)):
                d=de2000(sim(src[x],k),sim(src[y],k))
                if d<worst[0]: worst=(d,(k,kind,x,y))
    return minc,worst
hexc=lambda r:'#%02x%02x%02x'%tuple(int(v) for v in r)
if __name__=='__main__':
    cur={'Blue':(0x2f,0x6f,0xb3),'Green':(0x2e,0x8b,0x57),'Red':(0xc0,0x39,0x2b),'Orange':(0xd4,0x84,0x0a),'Purple':(0x7b,0x4f,0xa0),'Grey':(0x66,0x66,0x66)}
    print('current a=0.35:', evaluate(cur,0.35))
