"""Generate original synthetic demo HLS (no external downloads or copyrighted media).

Requires FFmpeg on PATH. Run once; the generated media is included with this MVP.
"""
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "media"


def main():
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise SystemExit("FFmpeg is required to regenerate demo media. Existing media can be used without it.")
    for asset, source, frequency in [("demo-pattern", "testsrc2", 440), ("demo-colors", "smptebars", 660)]:
        folder = ROOT / asset
        folder.mkdir(parents=True, exist_ok=True)
        for height, rate in [(360, "600k"), (180, "180k")]:
            subprocess.run([
                ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
                f"{source}=size=640x360:rate=24:duration=90", "-f", "lavfi", "-i",
                f"sine=frequency={frequency}:sample_rate=44100:duration=90",
                "-vf", f"scale=-2:{height}", "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
                "-b:v", rate, "-g", "96", "-keyint_min", "96", "-sc_threshold", "0",
                "-c:a", "aac", "-b:a", "48k", "-af", "volume=0.08", "-shortest",
                "-hls_time", "4", "-hls_playlist_type", "vod", "-hls_flags", "independent_segments",
                "-hls_segment_filename", str(folder / f"{height}p_%03d.ts"),
                str(folder / f"{height}p.m3u8"),
            ], check=True)
        (folder / "master.m3u8").write_text(
            "#EXTM3U\n#EXT-X-VERSION:3\n"
            '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360\n360p.m3u8\n'
            '#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=320x180\n180p.m3u8\n',
            encoding="utf-8",
        )
        print(f"Generated {asset}")


if __name__ == "__main__":
    main()
