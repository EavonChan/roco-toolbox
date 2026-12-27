#!/usr/bin/env python3
"""
Convert a 2x2 (4-frame) chibi working sprite sheet on a solid white background
into:
  1. Transparent 32-bit animated WebP (smooth alpha, zero jagged edges for Electron/Web)
  2. Transparent animated GIF (disposal=2, universal sharing for QQ/WeChat/Markdown)
  3. 4-frame visual QA contact sheet PNG on both card-blue and dark-checker backgrounds.

Usage:
  python build_chibi_anim.py <input_sheet> <output_prefix> [--size 256] [--fps 4.5] [--bg-thresh 230]
"""

import argparse
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw


def find_split(nonwhite_mask: np.ndarray, axis: int) -> int:
    """Find the cleanest empty row/col near the midpoint to avoid slicing props."""
    length = nonwhite_mask.shape[axis]
    counts = nonwhite_mask.sum(axis=1 - axis)
    lo, hi = int(length * 0.44), int(length * 0.56)
    return int(np.argmin(counts[lo:hi]) + lo)


def remove_white_bg(cell: Image.Image, bg_thresh: int = 230, sat_thresh: int = 22) -> Image.Image:
    """Border flood-fill background removal with 1px anti-aliased fringe softening."""
    arr = np.array(cell.convert("RGBA"), dtype=np.uint8)
    h, w, _ = arr.shape
    r = arr[:, :, 0].astype(np.int32)
    g = arr[:, :, 1].astype(np.int32)
    b = arr[:, :, 2].astype(np.int32)
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    is_bg = (mn > bg_thresh) & ((mx - mn) < sat_thresh)

    # Seal the bottom torso span so flood-fill from side edges can never sneak under a
    # flush-cropped white shirt hem and make the character's shirt transparent.
    bot_nonbg = np.where(~is_bg[max(0, h - 6) :, :])
    if len(bot_nonbg[1]) > 0:
        bx0, bx1 = int(bot_nonbg[1].min()), int(bot_nonbg[1].max())
        is_bg[max(0, h - 3) :, bx0 : bx1 + 1] = False

    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    # Seed top, left, and right borders ONLY (never bottom-center, because bust-up white shirts
    # often meet the bottom edge flush and must stay opaque!).
    for x in range(w):
        if is_bg[0, x]:
            visited[0, x] = True
            q.append((0, x))
    for y in range(h):
        if is_bg[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if is_bg[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        y, x = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_bg[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    out = arr.copy()
    out[visited, 3] = 0

    # Soften 1px anti-aliased white fringe adjacent to transparent background
    bg_dilated = np.zeros((h, w), dtype=bool)
    bg_dilated[1:, :] |= visited[:-1, :]
    bg_dilated[:-1, :] |= visited[1:, :]
    bg_dilated[:, 1:] |= visited[:, :-1]
    bg_dilated[:, :-1] |= visited[:, 1:]
    fringe = bg_dilated & (~visited)
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    soft = fringe & (lum > 205) & ((mx - mn) < 32)
    alpha_scale = np.clip((246.0 - lum[soft]) / 45.0, 0.0, 1.0)
    out[soft, 3] = (alpha_scale * 255.0).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def build_frames(
    src_path: Path,
    size: int = 256,
    bg_thresh: int = 230,
    pad: int = 6,
) -> list[Image.Image]:
    src = Image.open(src_path).convert("RGBA")
    w, h = src.size
    arr = np.array(src)
    nonwhite = arr[:, :, :3].mean(axis=2) < 245

    mid_y = find_split(nonwhite, axis=0)
    mid_x = find_split(nonwhite, axis=1)
    boxes = [
        (0, 0, mid_x, mid_y),
        (mid_x, 0, w, mid_y),
        (0, mid_y, mid_x, h),
        (mid_x, mid_y, w, h),
    ]

    cutouts = []
    bboxes = []
    for box in boxes:
        co = remove_white_bg(src.crop(box), bg_thresh=bg_thresh)
        alpha = np.array(co)[:, :, 3]
        ys, xs = np.where(alpha > 45)
        if len(xs) == 0:
            raise ValueError(f"Empty frame in {src_path} box={box}")
        x0, x1, y0, y1 = int(xs.min()), int(xs.max()) + 1, int(ys.min()), int(ys.max()) + 1
        cropped = co.crop((x0, y0, x1, y1))
        # Compute upper-half horizontal centroid (locks head X across frames even when props move)
        ca = np.array(cropped)[:, :, 3]
        top_half = ca[: max(1, int(ca.shape[0] * 0.65)), :]
        _, txs = np.where(top_half > 80)
        head_cx = float(txs.mean()) if len(txs) else cropped.width / 2.0
        cutouts.append((cropped, head_cx))
        bboxes.append((cropped.width, cropped.height))

    # Uniform scale across all 4 frames based on the largest frame dimension -> zero scale pulsing
    max_w = max(bw for bw, _ in bboxes)
    max_h = max(bh for _, bh in bboxes)
    scale = min((size - pad * 2) / max_w, (size - pad * 2) / max_h)

    frames: list[Image.Image] = []
    for cropped, head_cx in cutouts:
        nw = max(1, int(round(cropped.width * scale)))
        nh = max(1, int(round(cropped.height * scale)))
        resized = cropped.resize((nw, nh), Image.LANCZOS)
        scaled_cx = head_cx * scale
        px = int(round(size / 2.0 - scaled_cx))
        px = max(2, min(size - nw - 2, px))
        py = size - nh  # flush bottom anchor so head bobs naturally without vertical drift
        py = max(2, py)
        canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        canvas.paste(resized, (px, py), resized)
        frames.append(canvas)
    return frames


def rgba_to_gif_frame(img: Image.Image, matte=(244, 249, 255)) -> Image.Image:
    """Convert RGBA frame to crisp 255-color + 1-transparent-index GIF frame with clean matte."""
    arr = np.array(img, dtype=np.uint8)
    alpha = arr[:, :, 3]
    transparent = alpha < 110

    # Composite semi-transparent edges onto light card matte to prevent dark/white halo
    a = (alpha.astype(np.float32) / 255.0)[:, :, None]
    bg = np.array(matte, dtype=np.float32)[None, None, :]
    comp = np.clip(arr[:, :, :3].astype(np.float32) * a + bg * (1.0 - a), 0, 255).astype(np.uint8)
    rgb = Image.fromarray(comp, "RGB")
    pal = rgb.quantize(colors=255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)

    pal_arr = np.array(pal, dtype=np.uint8)
    pal_arr[transparent] = 255
    out = Image.fromarray(pal_arr, mode="P")
    palette = pal.getpalette() or []
    palette = palette[: 255 * 3] + [0] * max(0, 255 * 3 - len(palette)) + [matte[0], matte[1], matte[2]]
    out.putpalette(palette)
    return out


def save_contact_sheet(frames: list[Image.Image], check_path: Path) -> None:
    """Render 4 frames on light card background (top) + dark checker (bottom) for visual QA."""
    s = 128
    gap = 10
    w = gap + 4 * (s + gap)
    h = gap + 2 * (s + gap)
    sheet = Image.new("RGBA", (w, h), (235, 241, 252, 255))
    draw = ImageDraw.Draw(sheet)

    for i, f in enumerate(frames):
        small = f.resize((s, s), Image.LANCZOS)
        x = gap + i * (s + gap)
        # Top row: simulated light workbench card
        y1 = gap
        draw.rounded_rectangle([x, y1, x + s, y1 + s], radius=14, fill=(244, 249, 255, 255), outline=(147, 197, 253, 255), width=2)
        sheet.paste(small, (x, y1), small)

        # Bottom row: dark checkerboard to expose any stray white halo
        y2 = gap * 2 + s
        cell = 16
        for ry in range(0, s, cell):
            for rx in range(0, s, cell):
                c = (56, 68, 92, 255) if ((rx // cell + ry // cell) % 2 == 0) else (42, 52, 74, 255)
                draw.rectangle([x + rx, y2 + ry, x + min(s, rx + cell), y2 + min(s, ry + cell)], fill=c)
        sheet.paste(small, (x, y2), small)

    sheet.save(check_path)


def main() -> None:
    parser = argparse.ArgumentParser(description="Build transparent animated WebP & GIF from a 2x2 chibi sheet.")
    parser.add_argument("input_sheet", type=Path)
    parser.add_argument("output_prefix", type=Path, help="Output path prefix without extension")
    parser.add_argument("--size", type=int, default=256)
    parser.add_argument("--fps", type=float, default=4.5)
    parser.add_argument("--bg-thresh", type=int, default=230)
    parser.add_argument("--pad", type=int, default=6)
    parser.add_argument("--check-out", type=Path, default=None)
    args = parser.parse_args()

    frames = build_frames(args.input_sheet, size=args.size, bg_thresh=args.bg_thresh, pad=args.pad)
    duration_ms = int(round(1000.0 / max(0.5, args.fps)))

    args.output_prefix.parent.mkdir(parents=True, exist_ok=True)
    webp_path = args.output_prefix.with_suffix(".webp")
    gif_path = args.output_prefix.with_suffix(".gif")
    check_path = args.check_out or args.output_prefix.with_name(args.output_prefix.name + "_check.png")

    # 1. Animated WebP (true 32-bit smooth transparency)
    frames[0].save(
        webp_path,
        save_all=True,
        append_images=frames[1:],
        duration=duration_ms,
        loop=0,
        lossless=False,
        quality=92,
        method=6,
        background=(0, 0, 0, 0),
    )

    # 2. Animated GIF (universal sharing)
    gif_frames = [rgba_to_gif_frame(f) for f in frames]
    gif_frames[0].save(
        gif_path,
        save_all=True,
        append_images=gif_frames[1:],
        duration=duration_ms,
        loop=0,
        transparency=255,
        disposal=2,
        optimize=False,
    )

    # 3. Visual QA contact sheet
    save_contact_sheet(frames, check_path)
    print(f"OK webp={webp_path} ({webp_path.stat().st_size} B) gif={gif_path} ({gif_path.stat().st_size} B) check={check_path}")


if __name__ == "__main__":
    main()
