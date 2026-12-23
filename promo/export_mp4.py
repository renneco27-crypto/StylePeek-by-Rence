#!/usr/bin/env python3
"""
Zero-drop-frame headless MP4 exporter for stylepeek_by_rence 2.1.0 Launch Film.
Steps window.renderFrame(0..839) in Playwright (Edge/Chrome) and pipes PNG frames
directly into ffmpeg to produce a crisp 1080p/720p H.264 MP4.
"""

import argparse
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright


def main():
    parser = argparse.ArgumentParser(description="Export promo/index.html to MP4 with zero dropped frames")
    parser.add_argument("--html", default=str(Path(__file__).parent / "index.html"), help="Path to promo index.html")
    parser.add_argument("--out", default=str(Path(__file__).parent / "stylepeek_launch_film.mp4"), help="Output MP4 path")
    parser.add_argument("--fps", type=int, default=30, help="Frames per second (default: 30)")
    parser.add_argument("--frames", type=int, default=960, help="Total frames (default: 960)")
    parser.add_argument("--width", type=int, default=1920, choices=[1280, 1920], help="Output width (1280 or 1920)")
    parser.add_argument("--channel", default="msedge", help="Playwright browser channel (msedge or chrome)")
    args = parser.parse_args()

    html_path = Path(args.html).resolve()
    out_path = Path(args.out).resolve()
    vp_w = args.width + 80
    vp_h = int(args.width * 9 / 16) + 160

    ff_cmd = [
        "ffmpeg", "-y",
        "-f", "image2pipe",
        "-vcodec", "png",
        "-r", str(args.fps),
        "-i", "-",
        "-vf", f"scale={args.width}:-2:flags=lanczos",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-crf", "17",
        "-movflags", "+faststart",
        str(out_path),
    ]

    proc = subprocess.Popen(ff_cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel=args.channel)
            page = browser.new_page(viewport={"width": vp_w, "height": vp_h})
            page.goto("file:///" + str(html_path).replace("\\", "/") + "?frame=0", wait_until="networkidle")
            page.wait_for_timeout(300)
            loc = page.locator("#stageFrame")

            for f in range(args.frames):
                page.evaluate(f"window.renderFrame({f})")
                png_bytes = loc.screenshot(type="png")
                proc.stdin.write(png_bytes)
                if f % 60 == 0 or f == args.frames - 1:
                    print(f"[export_mp4] Rendered frame {f + 1}/{args.frames}")
            browser.close()
    finally:
        if proc.stdin:
            proc.stdin.close()
        _, err = proc.communicate()
        if proc.returncode != 0:
            raise RuntimeError(f"ffmpeg failed ({proc.returncode}): {err.decode(errors='ignore')}")

    print(f"[export_mp4] Saved: {out_path}")


if __name__ == "__main__":
    main()
