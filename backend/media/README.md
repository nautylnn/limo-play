# Limo Play synthetic demo media

These two 90-second videos are generated from FFmpeg's `testsrc2`/`smptebars`
video sources and a low-volume sine tone. They contain no downloaded films,
YouTube videos, Spotify audio, or third-party music. Generated for this project.

Each directory includes an HLS master, 180p/360p variants and MPEG-TS segments.
The server protects **every** playlist and segment with an expiring signed path.
Do not expose this directory as an unprotected static mount.

The generated files are included. FFmpeg is needed only to regenerate them:

```powershell
cd backend
.\.venv\Scripts\python.exe scripts\generate_demo_media.py
```

For production, replace these patterns with your own licensed assets and store
the renditions in a private object-storage origin behind a CDN. The local API
origin here is a classroom simplification, not a CDN implementation.
