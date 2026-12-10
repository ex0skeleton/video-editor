# FrostCut Studio

A hardware-accelerated, potato-PC friendly, dark frost-glassmorphism web video editor inspired by Premiere Pro, After Effects, and CapCut.

## Key Features
- **Timeline & Editing**: Multi-track timeline (`Overlay`, `Text/CC`, `Main`, `Audio`), Split/Cut at playhead (`Ctrl+B` / `S`), drag-to-rearrange, edge trim handles, magnetic snap, markers, and Undo/Redo (`Ctrl+Z` / `Ctrl+Y`).
- **Text & Motion**: Custom titles, lower thirds, and 12 text animations (`Fade In`, `Fade Out`, `Bounce In`, `Bounce Out`, `Slide Up/Down/Left`, `Typewriter`, `Zoom Pop`, `Glitch Flicker`).
- **Effects, Blur & Keying**: GPU-accelerated WebGL2 shader pipeline (with Canvas2D fallback) for **Gaussian Blur**, **Color Grading**, **Chroma Key (Green/Blue Screen + Spill Suppression)**, and **Background Removal** (on-demand AI segmentation worker + GPU edge-matte fallback).
- **Transitions**: Cross Dissolve, Dip to Black/White, Slide Left/Right, Wipe Left/Up, Zoom In, Motion Spin Blur.
- **Audio & AI Denoise**: Audio waveform rendering, **Audio Extraction** from video clips, volume/fades, and off-thread **AI Spectral Denoise** Web Worker with A/B toggle.
- **AI Captions**: On-demand Whisper AI transcription worker (WebGPU / WASM fallback) + zero-download Offline Smart VAD caption timing + `.SRT` import/export.
- **Keyframes**: Animate X, Y, Scale, Rotation, Opacity, Gaussian Blur, and Volume with Linear, Ease In, Ease Out, Ease In-Out, and Bounce curves.
- **Potato PC & Mobile Friendly**: Hardware profiler (`WebGPU`, `WebGL2`, `WebCodecs HW`, CPU cores/RAM), Proxy Low-Quality Preview (`360p` / `540p`) for low-stress editing, Reduced Glass Blur toggle, and mobile-responsive tabbed workspace.
- **Export & Thumbnail Studio**: Offline frame-accurate **MP4 (H.264 WebCodecs + mp4-muxer)**, **WebM**, and **WAV Audio** export, plus a **Thumbnail Studio** (`PNG`, `JPG`, `WebP`) with custom headlines and badges.

## Development
```bash
npm install
npm run dev
npm test
npm run build
```

## Push to GitHub & Deploy as a Webapp
1. Initialize and push to your GitHub repository:
   ```bash
   git init -b main
   git add .
   git commit -m "Initial commit: FrostCut Studio"
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
2. **GitHub Pages (automatic via `.github/workflows/deploy.yml`)**:
   - In your GitHub repo, go to **Settings → Pages → Source** and select **GitHub Actions**.
   - Every push to `main` automatically runs tests, builds `dist/`, and publishes your live HTTPS webapp.
3. **Vercel / Netlify / Cloudflare Pages**:
   - Connect the GitHub repo with build command `npm run build` and output directory `dist`.

