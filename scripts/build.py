#!/usr/bin/env python3
"""Build a static Pages directory and generate the media manifest + thumbnails."""
import argparse, hashlib, json, os, re, shutil, subprocess, sys
from pathlib import Path
from urllib.parse import quote
ROOT=Path(__file__).resolve().parents[1]
PARSER=argparse.ArgumentParser(); PARSER.add_argument('--out',default='_site'); args=PARSER.parse_args(); OUT=(ROOT/args.out).resolve()
if OUT==ROOT or OUT in ROOT.parents: raise SystemExit('Output must not overwrite the project.')
if OUT.exists(): shutil.rmtree(OUT)
OUT.mkdir(parents=True)
for f in ['index.html','style.css','app.js','legacy-v3.css','editha-portrait-v3.png']: shutil.copy2(ROOT/f,OUT/f)
(OUT/'.nojekyll').touch(); (OUT/'thumbs').mkdir()
EXT={'videos':{'.mp4','.m4v','.webm','.mov'},'music':{'.mp3','.m4a','.aac','.ogg','.wav','.flac'},'photos':{'.jpg','.jpeg','.png','.webp','.gif','.avif','.heic','.heif'}}
def run(cmd): return subprocess.run(cmd,capture_output=True,text=True,check=False)
def uri(path): return quote(path.as_posix(),safe='/')
def parts(path):
    s=path.stem.strip(); m=re.match(r'^(\d+)[\s_.-]+(.+)$',s)
    if m: return int(m[1]),m[2]
    return None,s
def name(path):
    _,s=parts(path); s=re.sub(r'_+|\s*-\s*',' ',s); return re.sub(r'\s+',' ',s).strip() or path.stem
def natural(s): return tuple((1,int(x)) if x.isdigit() else (0,x.casefold()) for x in re.split(r'(\d+)',s))
def key(path):
    n,_=parts(path); return (n is None,n or 0,natural(name(path)),path.name.casefold())
def probe(path):
    p=run(['ffprobe','-v','error','-show_entries','format=duration:stream=codec_type','-of','json',str(path)])
    try:
        obj=json.loads(p.stdout); d=float(obj.get('format',{}).get('duration',0)); return (round(d,2) if d>=0 and d<1e9 else None,any(s.get('codec_type')=='audio' for s in obj.get('streams',[])))
    except (ValueError,TypeError): return None,False
def mean(path):
    p=run(['ffmpeg','-hide_banner','-nostats','-i',str(path),'-vn','-af','volumedetect','-f','null','-']); m=re.search(r'mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB',p.stderr); return float(m.group(1)) if m else None
def thumb(path,kind,duration):
    slug=hashlib.sha256(str(path.relative_to(ROOT)).encode()).hexdigest()[:20]+'.jpg'; target=OUT/'thumbs'/slug
    cmd=['ffmpeg','-hide_banner','-loglevel','error','-y']
    if kind=='videos':cmd+=['-ss',str(min(2,(duration or 0)*.15))]
    cmd+=['-i',str(path),'-frames:v','1','-vf','scale=480:480:force_original_aspect_ratio=decrease','-q:v','4',str(target)]
    p=run(cmd)
    if p.returncode or not target.exists():
        target.unlink(missing_ok=True);print(f'Warning: thumbnail unavailable: {path.name}',file=sys.stderr);return None
    return uri(target.relative_to(OUT))
manifest={k:[] for k in EXT}
for kind,exts in EXT.items():
    folder=ROOT/kind; dest=OUT/kind;dest.mkdir();files=sorted([p for p in folder.iterdir() if p.is_file() and not p.name.startswith('.') and p.suffix.lower() in exts],key=key) if folder.exists() else []
    for f in files:
        if f.stat().st_size==0: print(f'Warning: skipping empty file {f.name}',file=sys.stderr);continue
        if f.suffix.lower() in {'.heic','.heif'}:
            # Convert unsupported phone formats for universal browser playback; ffmpeg availability varies.
            converted=dest/(f.stem+'--'+hashlib.sha256(f.name.encode()).hexdigest()[:8]+'.jpg');p=run(['ffmpeg','-v','error','-y','-i',str(f),'-frames:v','1','-q:v','2',str(converted)])
            if p.returncode or not converted.exists(): print(f'Warning: convert {f.name} to JPEG before uploading; skipped.',file=sys.stderr);continue
            output=converted
        else: output=dest/f.name;shutil.copy2(f,output)
        item={'name':name(f),'src':uri(output.relative_to(OUT))}
        if kind in ('videos','music'):
            d,has_audio=probe(f);item['duration']=d
            if has_audio:item['meanDb']=mean(f)
        if kind=='videos':
            item['thumb']=thumb(f,kind,item.get('duration'))
            caption=f.with_suffix('.vtt')
            if caption.is_file(): shutil.copy2(caption,dest/caption.name);item['captions']=uri((dest/caption.name).relative_to(OUT))
        if kind=='photos':item['thumb']=thumb(f,kind,None)
        if kind=='music':
            _,raw=parts(f); bits=re.split(r'\s+-\s+',raw,maxsplit=1)
            if len(bits)==2:item['artist']=bits[0].replace('_',' ').strip();item['name']=bits[1].replace('_',' ').strip()
        manifest[kind].append(item)
(OUT/'media.js').write_text('window.EDITHA_MEDIA = '+json.dumps(manifest,ensure_ascii=True,indent=2,allow_nan=False)+';\nwindow.EDITHA_DRIVE_KEY = '+json.dumps(os.environ.get('EDITHA_DRIVE_API_KEY','').strip(),ensure_ascii=True)+';\n',encoding='utf-8')
size=sum(p.stat().st_size for p in OUT.rglob('*') if p.is_file()); print('Built:',', '.join(f'{len(v)} {k}' for k,v in manifest.items()),f'({size/1024/1024:.1f} MiB)')
if size>1_000_000_000: raise SystemExit('Published website exceeds the GitHub Pages 1 GB size limit. Compress media or host it elsewhere.')
