# Editha at 80 — Birthday Keepsake

Approved design (v08), now built as a static HTML/CSS/JavaScript site for GitHub Pages. There are no third-party players, accounts for guests, dependencies at runtime, tracking scripts, or advertisements added by the site. All media folders are empty until you upload your own.

## First-time setup (Mac, recommended)

1. Extract `editha80-final.zip`. Create a **public**, empty GitHub repository named `editha80` at https://github.com/new (do not initialize it with a README). Use GitHub Desktop (https://desktop.github.com/) if you prefer not to use Terminal.
2. In GitHub Desktop, choose File > Clone Repository and select `editha80`. Copy **all** contents of the extracted package into the cloned folder, including the hidden `.github` folder (in Finder press Command+Shift+Period to show hidden files) and `.gitignore`. Do not copy an extra enclosing folder. Never overwrite the clone's `.git` folder. Add media as described below if you have it already.
3. Commit the files to `main` and push to GitHub. In the repository on GitHub, choose **Settings > Pages > Build and deployment > Source > GitHub Actions**. In Actions, run **Build and publish birthday keepsake** using **Run workflow** on `main` if the initial workflow did not run or failed before Pages was configured.
4. After the Actions run is green, find the exact published URL under Settings > Pages. It will normally be `https://YOUR-USERNAME.github.io/editha80/`. Test it on your phone, then generate a **static QR code** for that production URL. Do not print a preview URL.

Alternatively, if you know Git, initialize the extracted folder and push to your empty repo (`git init -b main`, `git add .`, `git commit -m "Birthday keepsake"`, `git remote add origin YOUR_REPO_URL`, `git push -u origin main`). GitHub's web uploader is less reliable for hidden workflow folders; Desktop is recommended.

## Add or remove media — no code editing

Drop your actual files into the three folders and commit/push. The included workflow will automatically scan the folders, build the index and thumbnails, measure audio, and publish the new version. Use the folders directly (no subfolders). Delete a file and push to remove it from the current site; a public Git repository can retain previous versions in history.

```
editha80/
  index.html
  style.css
  app.js
  media.js         # empty starter manifest, generated at deployment
  videos/
    01 - Birthday Introduction.mp4
    Auntie Maria.mp4
    Uncle Robert.mp4
    Uncle Robert.vtt    # optional English captions, same stem
  photos/
    01 - Childhood.jpg
    02 - Family Memories.jpg
  music/
    01 - Artist - Song Title.mp3
    02 - Another Song.mp3
  scripts/build.py
  .github/workflows/pages.yml
```

Numbered files go first in numerical order; unnumbered files are alphabetized naturally. Filenames become display labels; the extension and numeric prefix are removed, underscores/dashes become spaces. The playlist accepts `Artist - Title` to show the artist separately. Visitors can also search or sort the video gallery. Use descriptive photo names (they double as alt text); include optional matching English `.vtt` captions for accessibility. If the actual video captions are in a different language, update `srclang` in app.js or include captions in the footage.

## Recommended formats and limits

- Videos: MP4, H.264 (AVC), AAC audio, 720p, original frame rate, 1.5–3 Mbps, web optimized / fast start. Portrait and landscape are both supported. MOV, M4V and WebM are indexed but codecs may not work on every phone; convert to MP4 H.264/AAC for reliable playback. Use HandBrake if necessary. Raw iPhone HEVC may not work everywhere.
- Photos: JPEG or WebP, ideally 1600–2400 px on the long edge. PNG/GIF/AVIF also indexed. HEIC/HEIF conversion is attempted on the runner but may fail; convert to JPEG first. Gallery thumbnails are generated at deployment, original photos are opened only when requested.
- Music: MP3 (128–192 kbps) or AAC in M4A for broad compatibility. Other common audio formats are indexed but may not work in every browser. Use only music you have permission to publish.
- GitHub browser uploader: 25 MiB per file; GitHub rejects normal Git files over 100 MiB. Published Pages site limit: 1 GB; monthly bandwidth soft limit 100 GB. Keep the entire media collection comfortably under 1 GB including generated thumbnails. Git LFS is not a solution for serving large Pages media. Keep originals backed up elsewhere.
- Public site and public repository: anyone with the link can access/download the media, and repository history can expose old versions. Get consent; do not upload sensitive content. The QR code is not access control.

## Playback notes

Guests tap Start watching or select a greeting. The current video plays inline; swiping up/down or Previous/Next changes videos. Auto-next can be disabled. Video has native accessible controls, optional VTT captions, no forced cropping. Only current and next video have sources attached. Browser autoplay restrictions can require a tap to start later videos; the player displays a Play video button when blocked.

Music is optional and starts on a user tap; the mini-player follows guests around the site. On the home/album/gallery the default gain is 35%; in the video screen it is capped at 8% and reduced further using the measured mean loudness of each clip and song (target about 24 dB below the clip). A quiet or unmeasured clip, or an unsupported/suspended Web Audio context, pauses background music for intelligibility. This is conservative track-level ducking, not a speech detector; extremely quiet moments can still vary, and browser/device restrictions can interrupt concurrent playback. Guests can pause music at any time. No music is bundled.

## Preview on your Mac (optional)

Install Python 3 and FFmpeg (e.g. `brew install ffmpeg`), then from the project folder run `python3 scripts/build.py --out _site` and `python3 -m http.server 8000 --directory _site`. Open http://localhost:8000. Re-run the build after changing media. Opening index.html alone shows the empty starter collection because the media index is generated by the build, not by the browser.

## Reference
- GitHub Pages configuration: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- GitHub Pages limits: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
- GitHub large-file limits: https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github

GitHub Pages can be free for a public repository, but no provider guarantees permanent free hosting. Keep the account and backups available. Nothing has been published from ChatGPT.
