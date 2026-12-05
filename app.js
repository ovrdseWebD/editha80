
'use strict';

// GOOGLE DRIVE MEDIA

async function loadDriveMedia(local) {
  const key = String(window.EDITHA_DRIVE_KEY || '').trim();

  if (!key) return { data: local, warnings: [] };

  const folders = {
    videos: '1qOw2ITk6u8HUp5RSd2p2_phXuwqMjXyK',
    photos: '1Pk9nZqQ-9qyPJ-fcBDQ4awFTrE4dscZu',
    music: '1mwyqfvdPJQ63x5trXnJOC1ZAAAQS9tCh'
  };

  const prefixes = {
    videos: 'video/',
    photos: 'image/',
    music: 'audio/'
  };

  const merged = { ...local };
  const warnings = [];
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  const collator = new Intl.Collator(undefined, {
    numeric: true,
    sensitivity: 'base'
  });

  function parseName(filename) {
    const stem = filename
      .replace(/\.(mp4|mov|m4v|webm|jpg|jpeg|png|webp|gif|avif|mp3|m4a|aac|ogg|wav|flac)$/i, '')
      .trim();

    const prefix = stem.match(/^(\d+)[\s_.-]+(.+)$/);

    return {
      order: prefix ? Number(prefix[1]) : Infinity,
      name: (prefix ? prefix[2] : stem)
        .replace(/_+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    };
  }

  async function list(kind, folderId) {
    let page = '';
    const items = [];
    const seen = new Set();

    do {
      const params = new URLSearchParams({
        key,
        q: `'${folderId}' in parents and trashed = false`,
        pageSize: '100',
        fields: 'nextPageToken,incompleteSearch,files(id,name,mimeType,size,thumbnailLink,videoMediaMetadata(durationMillis),capabilities(canDownload),resourceKey)'
      });

      if (page) params.set('pageToken', page);

      const response = await fetch(
        'https://www.googleapis.com/drive/v3/files?' + params,
        {
          signal: controller.signal,
          credentials: 'omit',
          cache: 'no-store'
        }
      );

      if (!response.ok) {
        throw new Error('Drive HTTP ' + response.status);
      }

      const result = await response.json();

      if (result.incompleteSearch) {
        throw new Error('Incomplete Drive listing');
      }

      for (const file of result.files || []) {
        if (!file.id || seen.has(file.id)) continue;

        if (!String(file.mimeType).startsWith(prefixes[kind])) {
          continue;
        }

        if (file.size === '0') continue;

        if (
          kind !== 'videos' &&
          file.capabilities?.canDownload === false
        ) continue;

        seen.add(file.id);

        const parsed = parseName(file.name);
        let name = parsed.name;
        let artist;

        if (kind === 'music') {
          const parts = name.split(/\s+-\s+/);

          if (parts.length > 1) {
            artist = parts.shift();
            name = parts.join(' - ');
          }
        }

        const id = encodeURIComponent(file.id);

        const url = new URL(
          'https://www.googleapis.com/drive/v3/files/' + id
        );

        url.search = new URLSearchParams({
          alt: 'media',
          key
        });

        const view = new URL(
          `https://drive.google.com/file/d/${id}/view`
        );

        const preview = new URL(
          `https://drive.google.com/file/d/${id}/preview`
        );

        if (file.resourceKey) {
          view.searchParams.set('resourcekey', file.resourceKey);
          preview.searchParams.set('resourcekey', file.resourceKey);
        }

        const millis = Number(
          file.videoMediaMetadata?.durationMillis
        );

        items.push({
          id: file.id,
          name,
          artist,
          order: parsed.order,
          filename: file.name,
          src: url.href,
          thumb: file.thumbnailLink || null,
          duration: millis > 0 ? millis / 1000 : null,
          drive: true,
          view: view.href,
          preview: preview.href
        });
      }

      page = result.nextPageToken || '';

    } while (page);

    return items.sort((a, b) =>
      (a.order === b.order ? 0 : a.order < b.order ? -1 : 1) ||
      collator.compare(a.name, b.name) ||
      collator.compare(a.filename, b.filename)
    );
  }

  try {
    await Promise.all(
      Object.entries(folders).map(async ([kind, id]) => {
        try {
          const items = await list(kind, id);

          if (items.length) merged[kind] = items;

        } catch (error) {
          warnings.push(kind);
          console.warn('Drive unavailable:', kind, error);
        }
      })
    );
  } finally {
    clearTimeout(timeout);
  }

  return { data: merged, warnings };
}


// APPLICATION

(async () => {

  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));

  const esc = s => String(s ?? '').replace(
    /[&<>"']/g,
    c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[c]
  );

  const initial = window.EDITHA_MEDIA || {};
  const homeButtons = $$('#home button');

  if (window.EDITHA_DRIVE_KEY) {
    $('.home-count').textContent = 'Loading birthday memories…';
    homeButtons.forEach(b => b.disabled = true);
  }

  const { data, warnings } = await loadDriveMedia(initial);

  homeButtons.forEach(b => b.disabled = false);

  const videos = data.videos || [];
  const photos = data.photos || [];
  const songs = data.music || [];

  const reels = $('#reels');
  const audio = $('#music');
  const gallery = $('#gallery');
  const photogrid = $('#photogrid');

  let screen = 'home';
  let backTo = 'home';
  let current = -1;
  let photo = 0;
  let song = 0;
  let wantsMusic = false;
  let musicView = false;
  let activeVideo = null;
  let noticeTimer;
  let pendingScroll;
  let initialScroll = false;
  let videoEpoch = 0;

  const paths = {
    play: '<path d="m7 4 14 8-14 8z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
    prev: '<path d="M5 5v14M19 5 7 12l12 7z" fill="currentColor"/>',
    next: '<path d="M19 5v14M5 5l12 7-12 7z" fill="currentColor"/>',
    music: '<path d="M9 18V5l12-2v13M9 9l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/>',
    home: '<path d="m3 10 9-7 9 7v10h-6v-7H9v7H3z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    photo: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 18 6-6 4 4 3-3 5 5"/>',
    back: '<path d="m14 5-7 7 7 7"/>'
  };

  const icon = n =>
    `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[n]}</svg>`;

  $$('[data-icon]').forEach(e =>
    e.innerHTML = icon(e.dataset.icon)
  );

  $$('[data-symbol]').forEach(e =>
    e.insertAdjacentHTML('afterbegin', icon(e.dataset.symbol))
  );

  const duration = v =>
    Number.isFinite(v) && v >= 0
      ? `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`
      : '';

  const empty = t => `<div class="empty">${esc(t)}</div>`;

  const motion = () =>
    matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth';

  function notice(text) {
    clearTimeout(noticeTimer);

    const el = $('#notice');

    el.textContent = text;
    el.hidden = false;

    noticeTimer = setTimeout(() => el.hidden = true, 5000);
  }


  // PLAYER STYLING

  const style = document.createElement('style');

  style.textContent = `
    .video-frame {
      position: relative;
      isolation: isolate;
      overflow: hidden;
      background: #000;
    }

    .drive-player {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #000;
      border-radius: 9px;
    }

    .drive-player iframe {
      position: absolute;
      inset: 0;
      display: block;
      width: 100%;
      height: 100%;
      border: 0;
      background: #000;
      z-index: 20;
    }

    .drive-placeholder {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      background: #000;
      color: #e4d6c0;
      font: italic 20px Georgia, serif;
      pointer-events: none;
    }

    .drive-placeholder img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: contain;
      pointer-events: none;
    }

    .drive-play-button {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      z-index: 30;
      background: transparent;
      border: 0;
      color: white;
      cursor: pointer;
      padding: 20px;
      -webkit-tap-highlight-color: transparent;
      touch-action: manipulation;
    }

    .drive-play-circle {
      display: grid;
      place-items: center;
      width: 76px;
      height: 76px;
      border: 2px solid white;
      border-radius: 50%;
      background: rgba(0,0,0,.7);
      box-shadow: 0 4px 25px #0006;
    }

    .drive-play-circle svg {
      width: 34px;
      height: 34px;
      margin-left: 4px;
    }

    .drive-play-label {
      font-size: 14px;
      font-weight: 600;
      background: #000b;
      padding: 7px 14px;
      border-radius: 20px;
      white-space: nowrap;
    }

    .drive-link {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      padding: 10px 15px;
      margin-top: 10px;
      min-height: 40px;
      border: 1px solid #ffffff45;
      border-radius: 7px;
      background: #ffffff08;
      color: #e4d6c0;
      font-size: 12px;
      text-decoration: none;
    }

    .drive-link:hover {
      background: #ffffff18;
    }

    .drive-hint {
      color: #e4d6c0;
      font-size: 11px;
      margin: 7px 0 0;
      line-height: 1.5;
    }

    .reelmeta {
      flex-shrink: 0;
    }

    .reelmeta strong {
      font-size: clamp(18px, 5vw, 24px);
    }

    .watch-tools {
      min-height: 44px;
      flex-shrink: 0;
    }

    @media (max-height: 750px) {
      .reel {
        gap: 7px;
        padding-top: 5px;
        padding-bottom: 8px;
      }

      .drive-link {
        margin-top: 7px;
        min-height: 36px;
        padding: 7px 12px;
      }

      .drive-hint {
        display: none;
      }

      .nav {
        padding-top: 8px;
        padding-bottom: max(10px, env(safe-area-inset-bottom));
      }
    }
  `;

  document.head.appendChild(style);


  // MUSIC PLAYER

  function updateMusic() {
    let status = 'Music paused';

    if (!songs.length) {
      status = 'No songs added yet';
    } else if (screen === 'watch' && wantsMusic) {
      status = 'Paused for clear video audio';
    } else if (wantsMusic) {
      status = audio.paused ? 'Tap play to resume' : 'Now playing';
    }

    $$('.music-slot').forEach(slot => {
      slot.innerHTML = `
        <div class="player">
          <div class="album">${icon('music')}</div>

          <div class="meta">
            <div class="songname">
              ${esc(songs[song]?.name || 'Editha’s Favourite Songs')}
            </div>
            <div class="status">${esc(status)}</div>
          </div>

          <div class="transport">
            <button data-action="prevsong"
              aria-label="Previous song"
              ${songs.length < 2 ? 'disabled' : ''}>
              ${icon('prev')}
            </button>

            <button class="toggle"
              data-action="music"
              aria-label="${wantsMusic ? 'Pause' : 'Play'} music"
              ${songs.length ? '' : 'disabled'}>
              ${icon(wantsMusic ? 'pause' : 'play')}
            </button>

            <button data-action="nextsong"
              aria-label="Next song"
              ${songs.length < 2 ? 'disabled' : ''}>
              ${icon('next')}
            </button>
          </div>
        </div>
      `;
    });

    $('#tracklist').innerHTML = songs.length
      ? songs.map((s, i) => `
        <button class="track" data-song="${i}">
          <span class="album"
            style="background:${i % 2 ? '#695536' : '#374f3e'}">
            ${icon('music')}
          </span>

          <span class="info">
            <strong>${esc(s.name)}</strong>
            <small>
              ${esc(
                i === song && wantsMusic && !audio.paused
                  ? 'Now playing'
                  : s.artist || duration(s.duration) || 'Favourite song'
              )}
            </small>
          </span>

          <span class="songplay">
            ${icon(i === song && wantsMusic ? 'pause' : 'play')}
          </span>
        </button>
      `).join('')
      : empty('Her favourite songs will be added soon.');
  }

  function syncMusic() {
    if (!songs.length || !wantsMusic || screen === 'watch') {
      audio.pause();
      updateMusic();
      return;
    }

    if (audio.dataset.index !== String(song)) {
      audio.dataset.index = String(song);
      audio.src = songs[song].src;
      audio.load();
    }

    try { audio.volume = 0.35; } catch {}

    if (audio.paused) {
      audio.play().catch(() => updateMusic());
    }

    updateMusic();
  }

  function selectSong(i) {
    if (!songs.length) return;

    song = (i + songs.length) % songs.length;
    wantsMusic = true;

    syncMusic();
  }

  audio.addEventListener('ended', () => selectSong(song + 1));
  audio.addEventListener('play', updateMusic);
  audio.addEventListener('pause', updateMusic);

  audio.addEventListener('error', () => {
    wantsMusic = false;
    updateMusic();
    notice('This song could not be played. Try the next song.');
  });


  // NAVIGATION TABS

  function renderTabs() {
    $$('.tabs').forEach(tab => {
      tab.innerHTML = [
        ['home', 'Home', 'home'],
        ['videos', 'Videos', 'grid'],
        ['photos', 'Photos', 'photo'],
        ['songs', 'Music', 'music']
      ].map(([action, label, symbol]) => {

        const selected =
          (screen === action && !(action === 'home' && musicView)) ||
          (action === 'songs' && screen === 'home' && musicView);

        return `
          <button data-action="${action}"
            class="${selected ? 'selected' : ''}"
            ${selected ? 'aria-current="page"' : ''}>
            ${icon(symbol)}${label}
          </button>
        `;
      }).join('');
    });
  }


  // VIDEO GALLERY

  function renderGallery() {
    const q = $('#search').value.trim().toLocaleLowerCase();

    const found = videos
      .map((v, i) => ({ v, i }))
      .filter(({ v }) => v.name.toLocaleLowerCase().includes(q));

    const sort = $('#sort').value;

    if (sort !== 'file') {
      found.sort((a, b) =>
        a.v.name.localeCompare(b.v.name, undefined, {
          numeric: true,
          sensitivity: 'base'
        }) * (sort === 'za' ? -1 : 1)
      );
    }

    gallery.classList.toggle(
      'list',
      $('#layout').value === 'list'
    );

    $('#count').textContent =
      `${found.length} greeting${found.length === 1 ? '' : 's'}`;

    gallery.innerHTML = found.length
      ? found.map(({ v, i }) => `
        <button class="tile" data-video="${i}">
          <div class="thumb">
            <span class="placeholder">Editha</span>

            ${v.thumb ? `
              <img src="${esc(v.thumb)}"
                alt=""
                loading="lazy"
                decoding="async">
            ` : ''}

            <span class="circle">${icon('play')}</span>

            ${duration(v.duration) ? `
              <span class="duration">
                ${duration(v.duration)}
              </span>
            ` : ''}
          </div>

          <div>
            <strong>${esc(v.name)}</strong>
            <small>Birthday greeting</small>
          </div>
        </button>
      `).join('')
      : empty(
          videos.length
            ? 'No matching greetings.'
            : 'Birthday greetings will be added soon.'
        );
  }


  // PHOTO GALLERY

  function renderPhotos() {
    const photoCard = (p, i, short = false) => `
      <button class="${short ? '' : 'photo'}"
        data-photo="${i}"
        aria-label="View ${esc(p.name)}">

        ${short ? '' : '<div class="picture">'}

        <img src="${esc(p.thumb || p.src)}"
          ${p.thumb && p.drive
            ? `data-fallback="${esc(p.src)}"`
            : ''}
          alt=""
          loading="lazy"
          decoding="async">

        ${short ? '' : `</div><strong>${esc(p.name)}</strong>`}
      </button>
    `;

    photogrid.innerHTML = photos.length
      ? photos.map((p, i) => photoCard(p, i)).join('')
      : empty('Photo memories will be added soon.');

    $('#album-preview').innerHTML = photos.length
      ? photos.slice(0, 3)
          .map((p, i) => photoCard(p, i, true)).join('')
      : empty('Our photo album is coming soon.');

    $('#photo-link').textContent = photos.length
      ? `View all ${photos.length} photos →`
      : 'View photo album →';

    $('#photo-count').textContent =
      `${photos.length} photo${photos.length === 1 ? '' : 's'}`;

    $('[data-action="firstphoto"]').disabled = !photos.length;
  }

  document.addEventListener('error', e => {
    const el = e.target;

    if (el.tagName !== 'IMG') return;

    if (el.dataset.fallback) {
      const fallback = el.dataset.fallback;

      delete el.dataset.fallback;

      el.src = fallback;

    } else if (
      el.closest('.thumb') ||
      el.closest('.drive-placeholder')
    ) {
      el.hidden = true;
    }
  }, true);


  // GOOGLE DRIVE VIDEO PLAYER

  function previewURL(v) {
    try {
      const url = new URL(v.preview || v.view);

      if (url.hostname !== 'drive.google.com') return null;

      const match = url.pathname.match(/\/file\/d\/([^/]+)/);

      if (!match) return null;

      url.pathname = `/file/d/${match[1]}/preview`;

      url.searchParams.delete('usp');

      return url.href;

    } catch {
      if (!v.id) return null;

      return `https://drive.google.com/file/d/${encodeURIComponent(v.id)}/preview`;
    }
  }

  function drivePoster(v, i) {
    return `
      <div class="drive-placeholder">
        Editha

        ${v.thumb ? `
          <img src="${esc(v.thumb)}" alt="" loading="lazy">
        ` : ''}
      </div>

      <button
        type="button"
        class="drive-play-button"
        data-drive-play="${i}"
        aria-label="Play ${esc(v.name)}">

        <span class="drive-play-circle">
          ${icon('play')}
        </span>

        <span class="drive-play-label">
          Play video
        </span>

      </button>
    `;
  }

  function setNav() {
    $('[data-action="prevvideo"]').disabled = current <= 0;

    $('[data-action="nextvideo"]').textContent =
      current === videos.length - 1 ? 'All videos' : 'Next ↓';

    $('#bar').style.width =
      `${current >= 0 ? (current + 1) / videos.length * 100 : 0}%`;

    const autoLabel = $('#autonext')?.closest('label');

    if (autoLabel) {
      autoLabel.hidden = Boolean(videos[current]?.drive);
    }

    const hint = $('.navrow span');

    if (hint) {
      hint.innerHTML = videos[current]?.drive
        ? 'Choose next<br>to continue'
        : 'Swipe up<br>to continue';
    }
  }

  function buildReels() {
    reels.innerHTML = videos.map((v, i) => `
      <article class="reel" data-reel="${i}">

        <div class="video-frame">

          ${v.drive ? `
            <div class="drive-player">
              ${drivePoster(v, i)}
            </div>
          ` : `
            <video
              playsinline
              preload="none"
              controls
              aria-label="${esc(v.name)}"
              ${v.thumb ? `poster="${esc(v.thumb)}"` : ''}>
            </video>

            <button class="tapplay"
              data-action="playvideo">
              ▶ Play video
            </button>
          `}

        </div>

        <div class="reelmeta">

          <small>
            ${String(i + 1).padStart(2, '0')} / ${videos.length}
            · BIRTHDAY GREETING
          </small>

          <strong>${esc(v.name)}</strong>

          ${v.drive ? `
            <a class="drive-link"
              href="${esc(v.view)}"
              target="_blank"
              rel="noopener">
              Open in Google Drive ↗
            </a>

            <p class="drive-hint">
              If playback is unavailable, open the original video above.
            </p>
          ` : ''}

        </div>

      </article>
    `).join('');
  }

  function playDriveVideo(i) {
    const v = videos[i];
    const reel = reels.children[i];

    if (!v || !reel || !v.drive) return;

    const holder = reel.querySelector('.drive-player');
    const url = previewURL(v);

    if (!holder || !url) {
      notice('Unable to load this video. Open it in Google Drive.');
      return;
    }

    if (holder.querySelector('iframe')) return;

    audio.pause();

    const iframe = document.createElement('iframe');

    iframe.title = v.name;
    iframe.src = url;

    iframe.setAttribute(
      'allow',
      'autoplay; fullscreen; encrypted-media; picture-in-picture'
    );

    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('webkitallowfullscreen', '');
    iframe.setAttribute('mozallowfullscreen', '');

    iframe.loading = 'eager';

    iframe.style.cssText = `
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      display: block;
      border: 0;
      background: #000;
      z-index: 20;
    `;

    // Remove the thumbnail and play button completely.
    // Nothing is allowed to sit on top of the Google player.

    holder.replaceChildren(iframe);

    iframe.addEventListener('error', () => {
      if (current !== i || screen !== 'watch') return;

      holder.innerHTML = drivePoster(v, i);

      notice('Google Drive could not load. Use Open in Google Drive.');
    });

    notice('Tap play inside the video player if needed.');
  }

  function loadVideo(i) {
    const v = videos[i];
    const reel = reels.children[i];

    if (!v || !reel) return null;

    // Drive videos wait for a real user tap.
    // No automatic iframe loading or retry loops.

    if (v.drive) {
      const holder = reel.querySelector('.drive-player');

      if (
        holder &&
        !holder.querySelector('iframe') &&
        !holder.querySelector('.drive-play-button')
      ) {
        holder.innerHTML = drivePoster(v, i);
      }

      return null;
    }

    // Regular MP4 files use native browser playback.

    const el = reel.querySelector('video');

    if (!el) return null;

    if (!el.getAttribute('src')) {
      el.preload = 'metadata';
      el.src = v.src;

      if (v.captions) {
        const track = document.createElement('track');

        track.kind = 'captions';
        track.label = 'English';
        track.srclang = 'en';
        track.src = v.captions;

        el.appendChild(track);
      }

      el.load();
    }

    return el;
  }

  function unloadVideo(i) {
    const v = videos[i];
    const reel = reels.children[i];

    if (!v || !reel) return;

    if (v.drive) {
      const holder = reel.querySelector('.drive-player');

      if (holder?.querySelector('iframe')) {
        holder.innerHTML = drivePoster(v, i);
      }

      return;
    }

    const el = reel.querySelector('video');

    if (el?.getAttribute('src')) {
      el.pause();
      el.removeAttribute('src');

      el.querySelectorAll('track').forEach(t => t.remove());

      el.preload = 'none';
      el.load();

      const button = reel.querySelector('.tapplay');

      if (button) {
        button.hidden = false;
        button.textContent = '▶ Play video';
      }
    }
  }

  function tryPlay(el, i) {
    if (!el) return;

    const token = ++videoEpoch;
    const overlay = reels.children[i]?.querySelector('.tapplay');

    if (overlay) overlay.hidden = true;

    el.play().catch(() => {
      if (
        token === videoEpoch &&
        screen === 'watch' &&
        current === i &&
        overlay
      ) {
        overlay.hidden = false;
      }
    });
  }

  function activate(i, play = true) {
    if (i < 0 || i >= videos.length || screen !== 'watch') return;

    if (current === i) {
      if (play && activeVideo) tryPlay(activeVideo, i);
      return;
    }

    videoEpoch++;

    activeVideo?.pause();

    for (let k = 0; k < videos.length; k++) {
      if (k !== i) unloadVideo(k);
    }

    current = i;

    syncMusic();

    activeVideo = loadVideo(i);

    setNav();

    if (play && activeVideo) {
      tryPlay(activeVideo, i);
    }
  }

  function stopVideos() {
    videoEpoch++;

    activeVideo?.pause();

    activeVideo = null;
    current = -1;

    for (let i = 0; i < videos.length; i++) {
      unloadVideo(i);
    }
  }

  function scrollVideo(i, smooth = true) {
    if (!videos.length) return;

    const target = Math.max(
      0,
      Math.min(videos.length - 1, i)
    );

    // Avoid loading multiple Drive players during scrolling.

    if (
      !smooth ||
      motion() === 'auto' ||
      videos[current]?.drive ||
      videos[target]?.drive
    ) {
      initialScroll = true;

      reels.scrollTop = target * reels.clientHeight;

      activate(target);

      initialScroll = false;

    } else {
      reels.scrollTo({
        top: target * reels.clientHeight,
        behavior: 'smooth'
      });
    }
  }

  function show(s, focus = true) {
    if (screen === 'watch' && s !== 'watch') {
      stopVideos();
    }

    screen = s;

    $$('.screen').forEach(e => {
      e.hidden = e.id !== s;
    });

    if (s === 'videos') renderGallery();
    if (s === 'photoview') updatePhoto();

    renderTabs();
    syncMusic();

    if (focus) {
      $('#main').focus({ preventScroll: true });
    }
  }

  function watch(i) {
    if (!videos.length) {
      show('videos');
      return;
    }

    backTo = screen === 'home' ? 'home' : 'videos';

    initialScroll = true;

    show('watch');

    reels.scrollTop = i * reels.clientHeight;

    activate(i);

    initialScroll = false;
  }

  reels.addEventListener('scroll', () => {
    if (initialScroll || screen !== 'watch') return;

    cancelAnimationFrame(pendingScroll);

    pendingScroll = requestAnimationFrame(() => {
      if (screen !== 'watch' || !reels.clientHeight) return;

      const i = Math.max(
        0,
        Math.min(
          videos.length - 1,
          Math.round(reels.scrollTop / reels.clientHeight)
        )
      );

      if (i !== current) activate(i);
    });

  }, { passive: true });

  reels.addEventListener('ended', e => {
    if (e.target === activeVideo && $('#autonext').checked) {
      if (current < videos.length - 1) {
        scrollVideo(current + 1);
      } else {
        show('videos');
      }
    }
  }, true);

  reels.addEventListener('playing', e => {
    if (e.target.tagName !== 'VIDEO') return;

    if (e.target !== activeVideo) {
      e.target.pause();
      return;
    }

    const button =
      reels.children[current]?.querySelector('.tapplay');

    if (button) button.hidden = true;

  }, true);

  reels.addEventListener('error', e => {
    if (
      activeVideo &&
      e.target === activeVideo &&
      e.target.getAttribute('src')
    ) {
      const button =
        reels.children[current]?.querySelector('.tapplay');

      if (button) {
        button.hidden = false;
        button.textContent = 'Retry video';
      }

      notice('This video could not be played.');
    }
  }, true);

  reels.addEventListener('keydown', e => {
    if (
      e.target === reels &&
      ['ArrowUp', 'ArrowDown'].includes(e.key)
    ) {
      e.preventDefault();

      scrollVideo(
        current + (e.key === 'ArrowDown' ? 1 : -1)
      );
    }
  });


  // FULL SIZE PHOTO VIEWER

  function updatePhoto() {
    const p = photos[photo];

    if (!p) return;

    $('#full-photo').src = p.src;
    $('#full-photo').alt = p.alt || p.name;

    $('#pname').textContent = p.name;

    $('#pcount').textContent =
      `${photo + 1} of ${photos.length} photos`;

    $('#original').href = p.view || p.src;

    $('[data-action="prevphoto"]').disabled = photo === 0;

    $('[data-action="nextphoto"]').disabled =
      photo === photos.length - 1;
  }

  function openPhoto(i) {
    if (!photos.length) return;

    photo = Math.max(
      0,
      Math.min(photos.length - 1, i)
    );

    show('photoview');
  }

  function shiftPhoto(delta) {
    photo = Math.max(
      0,
      Math.min(photos.length - 1, photo + delta)
    );

    updatePhoto();
  }

  let sx = 0;
  let sy = 0;
  let oneTouch = false;

  $('#photobody').addEventListener('touchstart', e => {
    oneTouch = e.touches.length === 1;

    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;

  }, { passive: true });

  $('#photobody').addEventListener('touchend', e => {
    if (
      !oneTouch ||
      e.touches.length ||
      window.visualViewport?.scale > 1.05
    ) return;

    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;

    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      shiftPhoto(dx < 0 ? 1 : -1);
    }

  }, { passive: true });

  $('#photobody').addEventListener('keydown', e => {
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();

      shiftPhoto(e.key === 'ArrowRight' ? 1 : -1);
    }
  });


  // BUTTON ACTIONS

  document.addEventListener('click', e => {

    // Handle Drive playback before any other buttons.

    const driveButton = e.target.closest('[data-drive-play]');

    if (driveButton) {
      e.preventDefault();
      e.stopPropagation();

      const i = Number(driveButton.dataset.drivePlay);

      if (screen !== 'watch') return;

      if (current !== i) {
        activate(i, false);
      }

      playDriveVideo(i);

      return;
    }

    const v = e.target.closest('[data-video]');

    if (v) {
      watch(Number(v.dataset.video));
      return;
    }

    const p = e.target.closest('[data-photo]');

    if (p) {
      openPhoto(Number(p.dataset.photo));
      return;
    }

    const s = e.target.closest('[data-song]');

    if (s) {
      const i = Number(s.dataset.song);

      if (i === song && wantsMusic) {
        wantsMusic = false;
        syncMusic();
      } else {
        selectSong(i);
      }

      return;
    }

    const b = e.target.closest('[data-action]');

    if (!b) return;

    switch (b.dataset.action) {

      case 'home':
        musicView = false;
        show('home');
        $('.home-scroll').scrollTop = 0;
        break;

      case 'songs':
        musicView = true;
        show('home');

        $('#song-section').scrollIntoView({
          behavior: motion(),
          block: 'start'
        });

        break;

      case 'videos':
      case 'photos':
        musicView = false;
        show(b.dataset.action);
        break;

      case 'start':
        watch(0);
        break;

      case 'backvideo':
        show(backTo);
        break;

      case 'firstphoto':
        openPhoto(0);
        break;

      case 'prevphoto':
        shiftPhoto(-1);
        break;

      case 'nextphoto':
        shiftPhoto(1);
        break;

      case 'playlist':
        selectSong(0);
        break;

      case 'music':
        wantsMusic = !wantsMusic;
        syncMusic();
        break;

      case 'prevsong':
        selectSong(song - 1);
        break;

      case 'nextsong':
        selectSong(song + 1);
        break;

      case 'playvideo':
        if (activeVideo) {
          if (activeVideo.error) activeVideo.load();
          tryPlay(activeVideo, current);
        }
        break;

      case 'prevvideo':
        scrollVideo(current - 1);
        break;

      case 'nextvideo':
        if (current === videos.length - 1) {
          show('videos');
        } else {
          scrollVideo(current + 1);
        }
        break;
    }
  });


  // INITIALIZE

  $('#search').addEventListener('input', renderGallery);
  $('#sort').addEventListener('change', renderGallery);
  $('#layout').addEventListener('change', renderGallery);

  window.addEventListener('resize', () => {
    if (screen === 'watch' && current >= 0) {
      initialScroll = true;
      reels.scrollTop = current * reels.clientHeight;
      initialScroll = false;
    }
  });

  $('.home-count').textContent = videos.length
    ? `${videos.length} greeting${videos.length === 1 ? '' : 's'} · Made with love`
    : 'Made with love, for you.';

  if (!videos.length) {
    $('[data-action="start"]').textContent =
      'Birthday greetings coming soon';
  }

  if (!songs.length) {
    $('[data-action="playlist"]').disabled = true;
  }

  buildReels();
  renderPhotos();

  show('home', false);

  if (warnings.length) {
    notice('Some online memories could not be loaded. Showing the available collection.');
  }

})();
