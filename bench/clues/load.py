# Parse Open English WordNet YAML into: lemma -> [(pos, synset)] and synset -> (definition, members)
import yaml, glob, pickle, os
import sys
D=(sys.argv[1] if len(sys.argv) > 1 else '/tmp/oewn/english-wordnet') + '/src/yaml'
Loader=getattr(yaml,'CSafeLoader',yaml.SafeLoader)
entries={}
for f in sorted(glob.glob(D+'/entries-*.yaml')):
    for lemma,byPos in (yaml.load(open(f),Loader=Loader) or {}).items():
        for pos,info in byPos.items():
            for s in (info or {}).get('sense',[]) or []:
                entries.setdefault(str(lemma),[]).append((pos,s['synset']))
syn={}
for f in glob.glob(D+'/*.yaml'):
    b=os.path.basename(f)
    if b.startswith('entries') or b.startswith('frames'): continue
    data=yaml.load(open(f),Loader=Loader) or {}
    if not isinstance(data,dict): continue
    for sid,v in data.items():
        if isinstance(v,dict) and 'members' in v:
            syn[sid]=((v.get('definition') or [''])[0], v.get('members') or [], v.get('partOfSpeech'), (v.get('hypernym') or []) + (v.get('instance_hypernym') or []))
pickle.dump((entries,syn),open('wn.pkl','wb'))
print(len(entries),'lemmas',len(syn),'synsets')
