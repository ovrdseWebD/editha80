'use strict';
// Public Drive folders: lookup happens in the visitor's browser, not in GitHub Actions.
async function loadDriveMedia(local) {
  const key = typeof window.EDITHA_DRIVE_KEY === 'string' ? window.EDITHA_DRIVE_KEY.trim() : '';
  if (!key) return { data: local, warnings: [] };
  const folders = {videos:'1qOw2ITk6u8HUp5RSd2p2_phXuwqMjXyK',photos:'1Pk9nZqQ-9qyPJ-fcBDQ4awFTrE4dscZu',music:'1mwyqfvdPJQ63x5trXnJOC1ZAAAQS9tCh'};
  const types = {videos:/\.(mp4|m4v|webm|mov)$/i,photos:/\.(jpg|jpeg|png|webp|gif|avif)$/i,music:/\.(mp3|m4a|aac|ogg|wav|flac)$/i};
  const mimePrefixes={videos:'video/',photos:'image/',music:'audio/'};
  const collator = new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
  function nameParts(filename) {
    const stem=filename.replace(/\.[^.]+$/,'').trim();
    const prefix=stem.match(/^(\d+)[\s_.-]+(.+)$/);
    return {order:prefix?Number(prefix[1]):Infinity,name:(prefix?prefix[2]:stem).replace(/_+|\s*-\s*/g,' ').replace(/\s+/g,' ').trim()||stem};
  }
  const safeThumb = value => {try {const u=new URL(value);return u.protocol==='https:' && /(^|\.)googleusercontent\.com$|(^|\.)google\.com$|(^|\.)gstatic\.com$/.test(u.hostname)?u.href:null;}catch{return null;}};
  const merged={...local},warnings=[];
  const ac=new AbortController(),timeout=setTimeout(()=>ac.abort(),8000);
  async function list(kind,id){
    let page='', all=[], seen=new Set();
    do {
      const params=new URLSearchParams({key,q:`'${id}' in parents and trashed = false`,pageSize:'100',fields:'nextPageToken,incompleteSearch,files(id,name,mimeType,size,thumbnailLink,videoMediaMetadata(durationMillis),capabilities(canDownload))'});
      if(page) params.set('pageToken',page);
      const r=await fetch('https://www.googleapis.com/drive/v3/files?'+params,{signal:ac.signal,credentials:'omit',referrerPolicy:'strict-origin-when-cross-origin',cache:'no-store'});
      if(!r.ok) throw new Error('Drive returned HTTP '+r.status);
      const obj=await r.json();if(obj.incompleteSearch)throw new Error('Incomplete Drive listing');
      for(const f of obj.files||[]) {
        if(!f.id||seen.has(f.id)||!types[kind].test(f.name||'')||!String(f.mimeType).startsWith(mimePrefixes[kind])||f.capabilities?.canDownload===false||f.size==='0')continue;
        seen.add(f.id);
        const parsed=nameParts(f.name);
        const {order}=parsed; let {name}=parsed,artist;
        if(kind==='music'){const stem=f.name.replace(/\.[^.]+$/,'').trim().replace(/^\d+[\s_.-]+(?=.+$)/,'');const parts=stem.split(/\s+-\s+/);if(parts.length>1){artist=parts.shift().replace(/_+/g,' ').trim();name=parts.join(' - ').replace(/_+/g,' ').trim()||name;}}
        const url=new URL('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(f.id));
        url.search=new URLSearchParams({alt:'media',key});
        const millis=Number(f.videoMediaMetadata?.durationMillis);
        all.push({name,artist,order,filename:f.name,src:url.href,thumb:safeThumb(f.thumbnailLink),duration:Number.isFinite(millis)&&millis>0?millis/1000:null,drive:true,view:'https://drive.google.com/file/d/'+encodeURIComponent(f.id)+'/view'});
      }
      page=obj.nextPageToken||'';
    }while(page);
    return all.sort((a,b)=>(a.order===b.order?0:a.order<b.order?-1:1)||collator.compare(a.name,b.name)||collator.compare(a.filename,b.filename));
  }
  try {await Promise.all(Object.entries(folders).map(async ([kind,id])=>{
    try{const items=await list(kind,id);if(items.length)merged[kind]=items;}
    catch(e){warnings.push(kind);console.warn('Drive '+kind+' unavailable; using GitHub media.',e.name==='AbortError'?'Timeout':e.message);}
  }));}finally{clearTimeout(timeout);}
  return {data:merged,warnings};
}

(async()=>{
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const initial=window.EDITHA_MEDIA||{};
const loading=Boolean(window.EDITHA_DRIVE_KEY);
const homeButtons=$$('#home button');
if(loading){$('.home-count').textContent='Loading birthday memories…';homeButtons.forEach(b=>b.disabled=true);}
const {data,warnings}=await loadDriveMedia(initial);
if(loading)homeButtons.forEach(b=>b.disabled=false);
const videos=data.videos||[], photos=data.photos||[], songs=data.music||[];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={play:'<path d="m7 4 14 8-14 8z" fill="currentColor" stroke="none"/>',pause:'<path d="M8 5v14M16 5v14" stroke-width="3"/>',prev:'<path d="M5 5v14M19 5 7 12l12 7z" fill="currentColor"/>',next:'<path d="M19 5v14M5 5l12 7-12 7z" fill="currentColor"/>',music:'<path d="M9 18V5l12-2v13M9 9l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/>',home:'<path d="m3 10 9-7 9 7v10h-6v-7H9v7H3z"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',photo:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 18 6-6 4 4 3-3 5 5"/>',back:'<path d="m14 5-7 7 7 7"/>'};
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true">${paths[n]}</svg>`;
$$('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));$$('[data-symbol]').forEach(e=>e.insertAdjacentHTML('afterbegin',icon(e.dataset.symbol)));
const reels=$('#reels'), audio=$('#music'), gallery=$('#gallery'), photogrid=$('#photogrid');
const motion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
let screen='home', backTo='home', current=-1, photo=0, song=0, wantsMusic=false, musicView=false, ctx=null,gain=null,source=null, noticeTimer, pendingScroll=0, videoEpoch=0, activeVideo=null, musicEpoch=0, initialScroll=false;
const duration=v=>Number.isFinite(v)&&v>=0?`${Math.floor(v/60)}:${String(Math.floor(v%60)).padStart(2,'0')}`:'';
const empty=t=>`<div class="empty">${esc(t)}</div>`;
function notice(t){clearTimeout(noticeTimer);const n=$('#notice');n.textContent=t;n.hidden=false;noticeTimer=setTimeout(()=>n.hidden=true,5000);}
function musicTarget(){if(!songs.length)return 0;if(screen!=='watch')return .35;const v=videos[current],m=songs[song];if(m?.drive||!v||!Number.isFinite(v.meanDb)||!Number.isFinite(m.meanDb)||v.meanDb< -48)return 0;return Math.min(.08, Math.pow(10,(v.meanDb-m.meanDb-24)/20));}
// A Drive playlist uses native media playback: do not route cross-origin audio through Web Audio (which can silence it). Unknown loudness means music pauses during video.
function initAudio(){if(ctx||songs[song]?.drive)return;try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;ctx=new C();gain=ctx.createGain();source=ctx.createMediaElementSource(audio);source.connect(gain);gain.connect(ctx.destination);gain.gain.value=musicTarget();ctx.onstatechange=()=>{if(ctx.state!=='running'&&screen==='watch')audio.pause();updateMusic();};}catch(e){if(!source){ctx=null;gain=null;}else{try{source.connect(ctx.destination);}catch{}gain=null;}}}
function updateMusic(){const target=musicTarget(),blocked=screen==='watch'&&(!gain||ctx?.state!=='running'||target<=0);let status=!songs.length?'No songs added yet':blocked&&wantsMusic?'Paused for clear video audio':!wantsMusic?'Music paused':audio.paused?'Tap play to resume':screen==='watch'?'Quiet background music':'Now playing';
$$('.music-slot').forEach(slot=>{slot.innerHTML=`<div class="player"><div class="album">${icon('music')}</div><div class="meta"><div class="songname">${esc(songs[song]?.name||'Editha’s Favourite Songs')}</div><div class="status">${esc(status)}</div></div><div class="transport"><button data-action="prevsong" aria-label="Previous song" ${songs.length<2?'disabled':''}>${icon('prev')}</button><button class="toggle" data-action="music" aria-label="${wantsMusic?'Pause':'Play'} music" ${songs.length?'':'disabled'}>${icon(wantsMusic?'pause':'play')}</button><button data-action="nextsong" aria-label="Next song" ${songs.length<2?'disabled':''}>${icon('next')}</button></div></div>`});
$('#tracklist').innerHTML=songs.length?songs.map((s,i)=>`<button class="track" data-song="${i}"><span class="album" style="background:${i%2?'#695536':'#374f3e'}">${icon('music')}</span><span class="info"><strong>${esc(s.name)}</strong><small>${esc(i===song&&wantsMusic&&!audio.paused?'Now playing':s.artist||duration(s.duration)||'Favourite song')}</small></span><span class="songplay">${icon(i===song&&wantsMusic?'pause':'play')}</span></button>`).join(''):empty('Her favourite songs will be added soon.');
}
function mix(){const target=musicTarget();if(gain&&ctx){try{const t=ctx.currentTime;gain.gain.cancelScheduledValues(t);if(screen==='watch'){gain.gain.setValueAtTime(Math.min(gain.gain.value,target),t);}gain.gain.setTargetAtTime(target,t,.14);}catch{}}else if(screen!=='watch'){try{audio.volume=.35;}catch{}}}
function syncMusic({gesture=false}={}){if(!songs.length){updateMusic();return;}const epoch=++musicEpoch;if(gesture){initAudio();if(ctx&&ctx.state!=='running')ctx.resume().then(()=>{if(epoch===musicEpoch)syncMusic();}).catch(()=>{});}mix();const safe=screen!=='watch'||(gain&&ctx?.state==='running'&&musicTarget()>0);if(!wantsMusic||!safe){audio.pause();updateMusic();return;}if(audio.dataset.index!==String(song)){audio.dataset.index=String(song);audio.src=songs[song].src;audio.load();}if(audio.paused){audio.play().then(()=>{if(epoch===musicEpoch)updateMusic();}).catch(()=>{if(epoch===musicEpoch)updateMusic();});}updateMusic();}
function selectSong(i,gesture=true){if(!songs.length)return;song=(i+songs.length)%songs.length;wantsMusic=true;syncMusic({gesture});}
audio.addEventListener('ended',()=>selectSong(song+1,false));audio.addEventListener('play',updateMusic);audio.addEventListener('pause',updateMusic);audio.addEventListener('error',()=>{wantsMusic=false;updateMusic();notice('This song could not be played. Try the next song.');});
function renderTabs(){$$('.tabs').forEach(t=>{t.innerHTML=[['home','Home','home'],['videos','Videos','grid'],['photos','Photos','photo'],['songs','Music','music']].map(([a,l,ic])=>{const on=(screen===a&&!(a==='home'&&musicView))||(a==='songs'&&screen==='home'&&musicView);return `<button data-action="${a}" class="${on?'selected':''}" ${on?'aria-current="page"':''}>${icon(ic)}${l}</button>`}).join('')});}
function renderGallery(){const q=$('#search').value.trim().toLocaleLowerCase();const found=videos.map((v,i)=>({v,i})).filter(({v})=>v.name.toLocaleLowerCase().includes(q));const sort=$('#sort').value;if(sort!=='file')found.sort((a,b)=>a.v.name.localeCompare(b.v.name,undefined,{numeric:true,sensitivity:'base'})*(sort==='za'?-1:1));gallery.classList.toggle('list',$('#layout').value==='list');$('#count').textContent=`${found.length} greeting${found.length===1?'':'s'}`;gallery.innerHTML=found.length?found.map(({v,i})=>`<button class="tile" data-video="${i}"><div class="thumb"><span class="placeholder">Editha</span>${v.thumb?`<img src="${esc(v.thumb)}" alt="" loading="lazy" decoding="async">`:''}<span class="circle">${icon('play')}</span>${duration(v.duration)?`<span class="duration">${duration(v.duration)}</span>`:''}</div><div><strong>${esc(v.name)}</strong><small>Birthday greeting</small></div></button>`).join(''):empty(videos.length?'No matching greetings.':'Birthday greetings will be added soon.');}
function renderPhotos(){const photoCard=(p,i,short=false)=>`<button class="${short?'':'photo'}" data-photo="${i}" aria-label="View ${esc(p.name)}">${short?'':'<div class="picture">'}<img src="${esc(p.thumb||p.src)}" ${p.thumb&&p.drive?`data-fallback="${esc(p.src)}"`: ''} alt="" loading="lazy" decoding="async">${short?'':`</div><strong>${esc(p.name)}</strong>`}</button>`;photogrid.innerHTML=photos.length?photos.map((p,i)=>photoCard(p,i)).join(''):empty('Photo memories will be added soon.');$('#album-preview').innerHTML=photos.length?photos.slice(0,3).map((p,i)=>photoCard(p,i,true)).join(''):empty('Our photo album is coming soon.');$('#photo-link').textContent=photos.length?`View all ${photos.length} photos →`:'View photo album →';$('#photo-count').textContent=`${photos.length} photo${photos.length===1?'':'s'}`;$('[data-action="firstphoto"]').disabled=!photos.length;}
document.addEventListener('error',e=>{const el=e.target;if(el.tagName!=='IMG')return;if(el.dataset.fallback){const fallback=el.dataset.fallback;delete el.dataset.fallback;el.src=fallback;}else if(el.closest('.thumb'))el.hidden=true;},true);
function setNav(){const b=$('[data-action="prevvideo"]'),n=$('[data-action="nextvideo"]');b.disabled=current<=0;n.textContent=current===videos.length-1?'All videos':'Next ↓';$('#bar').style.width=`${current>=0?(current+1)/videos.length*100:0}%`;}
function buildReels(){reels.innerHTML=videos.map((v,i)=>`<article class="reel" data-reel="${i}"><div class="video-frame"><video playsinline preload="none" controls aria-label="${esc(v.name)}" ${v.thumb?`poster="${esc(v.thumb)}"`:''}></video><button class="tapplay" data-action="playvideo" hidden>▶ Play video</button></div><div class="reelmeta"><small>${String(i+1).padStart(2,'0')} / ${videos.length} · BIRTHDAY GREETING</small><strong>${esc(v.name)}</strong>${v.drive?`<a href="${esc(v.view)}" target="_blank" rel="noopener" style="display:inline-block;color:#fff8ed;font-size:13px;padding:8px 0;text-decoration:underline">Open in Google Drive ↗</a>`:''}</div></article>`).join('');}
function loadVideo(i,preload='metadata'){const v=videos[i],el=reels.children[i]?.querySelector('video');if(!v||!el)return null;if(!el.getAttribute('src')){el.preload=preload;el.src=v.src;if(v.captions){const t=document.createElement('track');t.kind='captions';t.label='English';t.srclang='en';t.src=v.captions;el.append(t);}el.load();}return el;}
function unloadVideo(i){const el=reels.children[i]?.querySelector('video');if(!el?.getAttribute('src'))return;el.pause();el.removeAttribute('src');el.querySelectorAll('track').forEach(t=>t.remove());el.preload='none';el.load();}
function tryPlay(el,i){if(!el)return;const token=++videoEpoch;const overlay=reels.children[i].querySelector('.tapplay');overlay.hidden=true;el.play().catch(()=>{if(token===videoEpoch&&screen==='watch'&&current===i)overlay.hidden=false;});}
function activate(i,play=true){if(i<0||i>=videos.length||screen!=='watch')return;if(current===i&&activeVideo){if(play)tryPlay(activeVideo,i);return;}videoEpoch++;if(activeVideo)activeVideo.pause();current=i;activeVideo=loadVideo(i,'auto');for(let k=0;k<videos.length;k++){if(k!==i&&k!==i+1)unloadVideo(k);}if(i+1<videos.length)loadVideo(i+1,'metadata');setNav();syncMusic();if(play)tryPlay(activeVideo,i);}
function stopVideos(){videoEpoch++;activeVideo?.pause();activeVideo=null;current=-1;for(let i=0;i<videos.length;i++)unloadVideo(i);}
function scrollVideo(i,smooth=true){if(!videos.length)return;const target=Math.max(0,Math.min(videos.length-1,i));if(!smooth||motion()==='auto'){reels.scrollTop=target*reels.clientHeight;activate(target);}else{reels.scrollTo({top:target*reels.clientHeight,behavior:'smooth'});}}
function show(s,focus=true){if(screen==='watch'&&s!=='watch')stopVideos();screen=s;$$('.screen').forEach(e=>{e.hidden=e.id!==s;});if(s==='videos')renderGallery();if(s==='photoview')updatePhoto();renderTabs();syncMusic();if(focus)$('#main').focus({preventScroll:true});}
function watch(i){if(!videos.length){show('videos');return;}backTo=screen==='home'?'home':'videos';initialScroll=true;show('watch');reels.scrollTop=i*reels.clientHeight;activate(i);initialScroll=false;}
reels.addEventListener('scroll',()=>{if(initialScroll||screen!=='watch')return;cancelAnimationFrame(pendingScroll);pendingScroll=requestAnimationFrame(()=>{if(screen!=='watch'||!reels.clientHeight)return;const i=Math.max(0,Math.min(videos.length-1,Math.round(reels.scrollTop/reels.clientHeight)));if(i!==current)activate(i);});},{passive:true});
reels.addEventListener('ended',e=>{if(e.target===activeVideo&&$('#autonext').checked){if(current<videos.length-1)scrollVideo(current+1);else show('videos');}},true);
reels.addEventListener('playing',e=>{if(e.target!==activeVideo){e.target.pause();return;}reels.children[current].querySelector('.tapplay').hidden=true;},true);
reels.addEventListener('error',e=>{if(e.target===activeVideo&&e.target.getAttribute('src')){const b=reels.children[current].querySelector('.tapplay');b.hidden=false;b.textContent='Retry video';notice(videos[current]?.drive?'Video could not play here. Try Open in Google Drive below the video.':'This video could not be played. Try another greeting.');}},true);
reels.addEventListener('keydown',e=>{if(e.target===reels&&['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();scrollVideo(current+(e.key==='ArrowDown'?1:-1));}});
function updatePhoto(){const p=photos[photo];if(!p)return;$('#full-photo').src=p.src;$('#full-photo').alt=p.alt||p.name;$('#pname').textContent=p.name;$('#pcount').textContent=`${photo+1} of ${photos.length} photos`;$('#original').href=p.view||p.src;$('[data-action="prevphoto"]').disabled=photo===0;$('[data-action="nextphoto"]').disabled=photo===photos.length-1;}
function openPhoto(i){if(!photos.length)return;photo=Math.max(0,Math.min(photos.length-1,i));show('photoview');}
function shiftPhoto(delta){photo=Math.max(0,Math.min(photos.length-1,photo+delta));updatePhoto();}
let sx=0,sy=0,oneTouch=false;$('#photobody').addEventListener('touchstart',e=>{oneTouch=e.touches.length===1;sx=e.touches[0].clientX;sy=e.touches[0].clientY;},{passive:true});$('#photobody').addEventListener('touchend',e=>{if(!oneTouch||e.touches.length||window.visualViewport?.scale>1.05)return;const dx=e.changedTouches[0].clientX-sx,dy=e.changedTouches[0].clientY-sy;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy))shiftPhoto(dx<0?1:-1);},{passive:true});$('#photobody').addEventListener('keydown',e=>{if(e.target===$('#photobody')&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();shiftPhoto(e.key==='ArrowRight'?1:-1);}});
document.addEventListener('click',e=>{const v=e.target.closest('[data-video]');if(v){watch(Number(v.dataset.video));return;}const p=e.target.closest('[data-photo]');if(p){openPhoto(Number(p.dataset.photo));return;}const s=e.target.closest('[data-song]');if(s){const i=Number(s.dataset.song);if(i===song&&wantsMusic){wantsMusic=false;syncMusic();}else selectSong(i);return;}const b=e.target.closest('[data-action]');if(!b)return;switch(b.dataset.action){case 'home':musicView=false;show('home');$('.home-scroll').scrollTop=0;break;case 'songs':musicView=true;show('home');$('#song-section').scrollIntoView({behavior:motion(),block:'start'});break;case 'videos':case 'photos':musicView=false;show(b.dataset.action);break;case 'start':watch(0);break;case 'backvideo':show(backTo);break;case 'firstphoto':openPhoto(0);break;case 'prevphoto':shiftPhoto(-1);break;case 'nextphoto':shiftPhoto(1);break;case 'playlist':selectSong(0);break;case 'music':wantsMusic=!wantsMusic;syncMusic({gesture:true});break;case 'prevsong':selectSong(song-1);break;case 'nextsong':selectSong(song+1);break;case 'playvideo':if(activeVideo){if(activeVideo.error)activeVideo.load();tryPlay(activeVideo,current);}break;case 'prevvideo':scrollVideo(current-1);break;case 'nextvideo':current===videos.length-1?show('videos'):scrollVideo(current+1);break;}});
$('#search').addEventListener('input',renderGallery);$('#sort').addEventListener('change',renderGallery);$('#layout').addEventListener('change',renderGallery);
window.addEventListener('resize',()=>{if(screen==='watch'&&current>=0){reels.scrollTop=current*reels.clientHeight;}});
$('.home-count').textContent=videos.length?`${videos.length} greeting${videos.length===1?'':'s'} · Made with love`:'Made with love, for you.';if(!videos.length)$('[data-action="start"]').textContent='Birthday greetings coming soon';if(!songs.length)$('[data-action="playlist"]').disabled=true;buildReels();renderPhotos();show('home',false);if(warnings.length)notice('Some online memories could not be loaded. Showing the available collection.');
})();
