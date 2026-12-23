#!/usr/bin/env python3
"""
Fast, zero-drop-frame headless MP4 exporter for stylepeek_by_rence 2.1.0 Launch Film.
Uses CDP Page.captureScreenshot (JPEG q=95) piped straight into ffmpeg H.264 (yuv420p)
and automatically mixes the real Mixkit royalty-free music + tactile foley SFX!
"""

import argparse
import base64
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright


def mix_real_audio(video_in: Path, audio_dir: Path, video_out: Path, duration_sec: float):
    bgm = audio_dir / "bgm_tech.mp3"
    if not bgm.exists():
        video_in.replace(video_out)
        return

    cues = [
        (6, "sfx_typing.mp3", 0.50, 0.85),
        (28, "sfx_pop.mp3", 0.55, None),
        (54, "sfx_pop.mp3", 0.55, None),
        (120, "sfx_click.mp3", 0.60, None),
        (142, "sfx_click.mp3", 0.60, None),
        (164, "sfx_click.mp3", 0.60, None),
        (188, "sfx_whoosh.mp3", 0.50, None),
        (230, "sfx_pop.mp3", 0.55, None),
        (306, "sfx_whoosh.mp3", 0.55, None),
        (436, "sfx_click.mp3", 0.55, None),
        (458, "sfx_click.mp3", 0.55, None),
        (480, "sfx_click.mp3", 0.55, None),
        (502, "sfx_click.mp3", 0.55, None),
        (540, "sfx_pop.mp3", 0.55, None),
        (578, "sfx_pop.mp3", 0.55, None),
        (616, "sfx_pop.mp3", 0.55, None),
        (652, "sfx_whoosh.mp3", 0.52, None),
        (739, "sfx_click.mp3", 0.65, None),
        (766, "sfx_chime.mp3", 0.60, None),
        (836, "sfx_whoosh.mp3", 0.52, None),
        (876, "sfx_chime.mp3", 0.65, None),
    ]

    inputs = ["-i", str(video_in), "-i", str(bgm)]
    fade_out_start = max(1.0, duration_sec - 1.8)
    filters = [
        f"[1:a]atrim=0:{duration_sec:.2f},volume=0.25,afade=t=in:st=0:d=0.8,afade=t=out:st={fade_out_start:.2f}:d=1.8[bgm]"
    ]
    mix_labels = ["[bgm]"]

    idx = 2
    for frame, fname, vol, trim_d in cues:
        fp = audio_dir / fname
        if not fp.exists():
            continue
        inputs += ["-i", str(fp)]
        ms = int(round((frame / 30.0) * 1000))
        trim_part = f"atrim=0:{trim_d:.2f}," if trim_d else ""
        filters.append(f"[{idx}:a]{trim_part}volume={vol:.2f},adelay={ms}|{ms}[s{idx}]")
        mix_labels.append(f"[s{idx}]")
        idx += 1

    filters.append(f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:normalize=0,alimiter=limit=0.95[aout]")
    cmd = [
        "ffmpeg", "-y",
        *inputs,
        "-filter_complex", ";".join(filters),
        "-map", "0:v:0",
        "-map", "[aout]",
        "-c:v", "copy",
        "-c:a", "aac",
        "-b:a", "192k",
        "-movflags", "+faststart",
        "-shortest",
        str(video_out),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    video_in.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description="Fast zero-drop-frame MP4 exporter with Mixkit music + foley")
    parser.add_argument("--html", default=str(Path(__file__).parent / "index.html"), help="Path to promo index.html")
    parser.add_argument("--out", default=str(Path(__file__).parent / "stylepeek_launch_film.mp4"), help="Output MP4 path")
    parser.add_argument("--fps", type=int, default=30, help="Frames per second (default: 30)")
    parser.add_argument("--frames", type=int, default=960, help="Total frames (default: 960)")
    parser.add_argument("--width", type=int, default=1280, choices=[1280, 1920], help="Output width (1280 or 1920)")
    parser.add_argument("--channel", default="msedge", help="Playwright browser channel (msedge or chrome)")
    args = parser.parse_args()

    html_path = Path(args.html).resolve()
    out_path = Path(args.out).resolve()
    silent_path = out_path.with_name(out_path.stem + "_silent.mp4")
    audio_dir = html_path.parent / "assets" / "audio"

    ff_cmd = [
        "ffmpeg", "-y",
        "-f", "image2pipe",
        "-vcodec", "mjpeg",
        "-r", str(args.fps),
        "-i", "-",
        "-vf", f"scale={args.width}:-2:flags=lanczos",
        "-c:v", "libx264",
        "-profile:v", "high",
        "-pix_fmt", "yuv420p",
        "-crf", "17",
        "-movflags", "+faststart",
        str(silent_path),
    ]

    proc = subprocess.Popen(ff_cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel=args.channel)
            page = browser.new_page(viewport={"width": 1120, "height": 820})
            page.goto("file:///" + str(html_path).replace("\\", "/") + "?frame=0", wait_until="networkidle")
            page.wait_for_timeout(250)
            box = page.locator("#stageFrame").bounding_box()
            cdp = page.context.new_cdp_session(page)
            clip = {"x": box["x"], "y": box["y"], "width": box["width"], "height": box["height"], "scale": 1}

            for f in range(args.frames):
                page.evaluate(f"window.renderFrame({f})")
                res = cdp.send("Page.captureScreenshot", {"format": "jpeg", "quality": 95, "clip": clip})
                proc.stdin.write(base64.b64decode(res["data"]))
                if f % 120 == 0 or f == args.frames - 1:
                    print(f"[export_mp4] Rendered {f + 1}/{args.frames}", flush=True)
            browser.close()
    finally:
        if proc.stdin:
            proc.stdin.close()
        _, err = proc.communicate()
        if proc.returncode != 0:
            raise RuntimeError(f"ffmpeg failed ({proc.returncode}): {err.decode(errors='ignore')}")

    print("[export_mp4] Mixing real Mixkit music + tactile foley...", flush=True)
    mix_real_audio(silent_path, audio_dir, out_path, args.frames / float(args.fps))
    print(f"[export_mp4] Done! Saved: {out_path}", flush=True)


if __name__ == "__main__":
    main()
