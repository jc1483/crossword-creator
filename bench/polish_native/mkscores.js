const fs=require('fs'),zlib=require('zlib'),E=require('/home/claude/web/js/engine.js');
const gz=f=>{const s=fs.readFileSync(f,'utf8');return zlib.gunzipSync(Buffer.from(s.match(/"([A-Za-z0-9+/=]{1000,})"/)[1],'base64')).toString();};
const main=E.parseWordlist(fs.readFileSync('/home/claude/web/wordlist30.txt','utf8')),extra=E.parseWordlist(gz('/home/claude/web/js/wordlist_extra.js'));
const promo=new Set(gz('/home/claude/web/js/wordlist_promoted.js').split(/\s+/).filter(Boolean).map(w=>w.toLowerCase()));
const W=new Map(extra); for(const [w,s] of main) W.set(w,s===50&&promo.has(w)?55:s);
W.set('lateent',55);
const o={}; for(const [w,s] of W) if(s>=40&&w.length>=3&&w.length<=21&&/^[a-z]+$/.test(w)) o[w]=s;
fs.writeFileSync('scores.json',JSON.stringify(o)); console.log(Object.keys(o).length,'snort',W.get('snort'),'skors',W.get('skors'),'lateens',W.get('lateens'));
