import json,urllib.request,urllib.parse,os,subprocess,time,sys
R=sys.argv[1]; os.makedirs(R,exist_ok=True)
def g(u,raw=False):
    for i in range(5):
        try:
            r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'curl/8'}),timeout=90)
            return r.read() if raw else json.load(r)
        except Exception as e:
            err=e; time.sleep(3*(i+1))
    print('fail',u[:120],err); return None
def rows(d,c,s,off,n):
    j=g(f"https://datasets-server.huggingface.co/rows?dataset={urllib.parse.quote(d)}&config={c}&split={s}&offset={off}&length={n}")
    return j['rows'] if j else []
def save(tag,i,src,text):
    b=g(src,True)
    if not b: return
    p=f"{R}/{tag}-{i:03d}"
    open(p+'.src','wb').write(b)
    subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-y','-i',p+'.src','-ar','16000','-ac','1','-c:a','pcm_s16le',p+'.wav'],check=False)
    os.remove(p+'.src'); open(p+'.txt','w').write(text)
n=0
for off in range(0,4000,200):
    for r in rows('edinburghcstr/ami','sdm','test',off,60):
        w=r['row']
        if w['end_time']-w['begin_time']>=6:
            save('en_ami',n,w['audio'][0]['src'],w['text']); n+=1
            if n>=60: break
    if n>=60: break
print('ami',n)
for lang in ['en_us','es_419','pt_br','de_de','fr_fr','ja_jp','ko_kr','cmn_hans_cn']:
    rs=rows('google/fleurs',lang,'test',0,20)
    for i,r in enumerate(rs): save(lang,i,r['row']['audio'][0]['src'],r['row']['transcription'])
    print(lang,len(rs),flush=True)
