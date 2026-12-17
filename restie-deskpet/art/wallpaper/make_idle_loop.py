#!/usr/bin/env python3
"""Seamless, very slow idle loop of the wallpaper illustration.

Not a Live2D rig (that needs layered art). This warps the single painting:
a little hair wind, a few blinks, a small head lean, a small hand shift,
and leaves that swell from the branch and settle back.
"""

import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import (
    binary_dilation,
    distance_transform_edt,
    gaussian_filter,
    label,
    map_coordinates,
)

SRC = Path(
    "/Users/shirleyzhang/.cursor/projects/Users-shirleyzhang-Desktop-Projects-mycoto"
    "/assets/mycoto-ccc933ac-d2f1-4ad2-8156-2f9a74483353.jpg"
)
OUT_DIR = Path("/Users/shirleyzhang/Desktop/Projects/Second Brain/restie-deskpet/art/wallpaper")
DEPS = OUT_DIR / "_deps"

# Motion is authored at the source 1024x576 size, then multiplied by scale.
FPS = 24
SECONDS = 18
# Iris oval in source pixels. The lid covers this oval from top to bottom.
EYE_CX, EYE_CY, EYE_RX, EYE_RY = 484.0, 281.0, 13.5, 11.0


def raised(t, center, width):
    """Smooth bump, 0 outside the window, zero derivative at the edges."""
    d = (t - center + 0.5) % 1.0 - 0.5
    u = np.abs(d) / (width * 0.5)
    return np.where(u < 1.0, 0.5 * (1.0 + np.cos(np.pi * u)), 0.0).astype(np.float32)


def blink_amount(t, center, width=0.034):
    """Relaxed blink: quicker close, slower open. 0 at the edges."""
    d = (t - center + 0.5) % 1.0 - 0.5
    half = width * 0.5
    u = d / half
    close_end = -0.32
    amt = np.zeros_like(u, dtype=np.float32)
    rising = (u >= -1.0) & (u < close_end)
    p = (u + 1.0) / (close_end + 1.0)
    amt = np.where(rising, 0.5 * (1.0 - np.cos(np.pi * np.clip(p, 0, 1))), amt)
    falling = (u >= close_end) & (u <= 1.0)
    p = (u - close_end) / (1.0 - close_end)
    amt = np.where(falling, 0.5 * (1.0 + np.cos(np.pi * np.clip(p, 0, 1))), amt)
    return np.where(np.abs(d) <= half, amt, 0.0).astype(np.float32)


def build(scale):
    im = Image.open(SRC).convert("RGB")
    if scale != 1:
        im = im.resize((1024 * scale, 576 * scale), Image.Resampling.LANCZOS)
    base = np.asarray(im)
    h, w = base.shape[:2]
    r = base[:, :, 0].astype(np.int16)
    g = base[:, :, 1].astype(np.int16)
    b = base[:, :, 2].astype(np.int16)
    yy, xx = np.mgrid[0:h, 0:w]
    s = float(scale)

    bg = np.abs(r - 177) + np.abs(g - 178) + np.abs(b - 173)
    fg = bg > 28

    face = ((xx - 448 * s) / (62 * s)) ** 2 + ((yy - 298 * s) / (68 * s)) ** 2 < 1
    hair = fg & (b > r + 8) & (b >= g - 2) & (b > 70) & (r < 195) & (xx < 650 * s) & (yy < 395 * s) & ~face
    strands = fg & (b > r + 12) & (b > g) & (xx < 300 * s) & (yy >= 340 * s) & (yy < 470 * s)
    hair = hair | strands
    skin = (r > 200) & (g > 185) & (b > 170) & (r + 15 >= b) & (xx < 640 * s) & (yy < 430 * s)
    hair = hair & ~binary_dilation(skin, iterations=max(2, int(3 * s)))

    leaf = (
        fg
        & (np.abs(r - g) < 26)
        & (r > b + 12)
        & (g > b + 8)
        & (r > 60)
        & (r < 215)
        & (yy > 340 * s)
        & ~((r > 210) & (g > 200))
    )
    torso = (xx > 290 * s) & (xx < 610 * s) & (yy > 390 * s)
    flower = (
        fg
        & (r > g + 6)
        & (r > b + 8)
        & (r > 155)
        & (r < 240)
        & (g > 130)
        & (b > 135)
        & (yy > 450 * s)
        & ~torso
        & ~leaf
    )
    branch = (
        fg
        & (r > g + 2)
        & (g + 8 >= b)
        & (r - b > 18)
        & (r < 165)
        & (r > 45)
        & (g < 155)
        & (yy > 360 * s)
        & (yy < 560 * s)
        & ~leaf
        & ~torso
    )

    # Whole skull plus the hand, so the grip moves as one piece.
    skull_e = ((xx - 800 * s) / (125 * s)) ** 2 + ((yy - 435 * s) / (105 * s)) ** 2 < 1
    hand = skull_e & fg & ~leaf & ~flower & ~branch

    # Hair moves more at the free ends.
    dist = np.hypot(xx - 430 * s, yy - 300 * s)
    tip = np.clip((dist - 20 * s) / (130 * s), 0.22, 1.0).astype(np.float32)
    hair_w = gaussian_filter(hair.astype(np.float32) * tip, 1.15 * s)

    e = ((xx - 390 * s) / (275 * s)) ** 2 + ((yy - 245 * s) / (195 * s)) ** 2
    head_w = np.clip(1.0 - e, 0, 1).astype(np.float32) ** 1.2
    head_w = gaussian_filter(head_w, 1.6 * s)

    hand_w = gaussian_filter(hand.astype(np.float32), 2.2 * s)
    hand_w = np.clip(hand_w, 0, 1)
    leaf_soft = gaussian_filter(leaf.astype(np.float32), 1.0 * s)
    hand_w *= np.clip(1.0 - leaf_soft * 1.4, 0, 1)

    grow_vx, grow_vy, sway_px, sway_py, leaf_phase, leaf_fade = leaf_fields(
        leaf | flower, branch, xx, yy, s
    )

    eye_cx = EYE_CX * s
    eye_cy = EYE_CY * s
    eye_rx = EYE_RX * s
    eye_ry = EYE_RY * s
    phase = (yy * (0.05 / s) + xx * (0.012 / s)).astype(np.float32)

    fields = {
        "hair_w": hair_w.astype(np.float32),
        "phase": phase,
        "head_w": head_w.astype(np.float32),
        "hand_w": hand_w.astype(np.float32),
        "pivot": (405 * s, 430 * s),
        "eye": (eye_cx, eye_cy, eye_rx, eye_ry),
        "grow_vx": grow_vx,
        "grow_vy": grow_vy,
        "sway_px": sway_px,
        "sway_py": sway_py,
        "leaf_phase": leaf_phase,
        "leaf_fade": leaf_fade,
        "scale": s,
        "xx": xx.astype(np.float32),
        "yy": yy.astype(np.float32),
    }
    masks = {
        "hair": hair,
        "leaf": leaf,
        "flower": flower,
        "branch": branch,
        "hand": hand,
    }
    return base, fields, masks


def leaf_fields(mask, branch, xx, yy, scale):
    h, w = mask.shape
    lab, n = label(mask)
    sizes = np.bincount(lab.ravel())
    keep = sizes >= max(40, int(80 * scale * scale))
    keep[0] = False
    lab = np.where(keep[lab], lab, 0)

    if int(branch.sum()) < 80:
        branch = np.zeros_like(mask)
        branch[int(455 * scale) : int(470 * scale), :] = True

    dist_b = distance_transform_edt(~branch)
    attach_x = np.zeros(n + 1, np.float32)
    attach_y = np.zeros(n + 1, np.float32)
    used = 0
    for i in range(1, n + 1):
        if not keep[i]:
            continue
        ys, xs = np.where(lab == i)
        j = int(np.argmin(dist_b[ys, xs]))
        attach_y[i] = ys[j]
        attach_x[i] = xs[j]
        used += 1

    leaf_bool = lab > 0
    dist_l, (iy, ix) = distance_transform_edt(~leaf_bool, return_indices=True)
    nearest = lab[iy, ix]
    reach = 8 * scale
    fade = np.clip(1.0 - dist_l / reach, 0, 1).astype(np.float32)
    ax = attach_x[nearest]
    ay = attach_y[nearest]
    vx = ((xx - ax) * fade).astype(np.float32)
    vy = ((yy - ay) * fade).astype(np.float32)
    vx[nearest == 0] = 0
    vy[nearest == 0] = 0

    length = np.hypot(vx, vy) + 1e-3
    # Perpendicular, so a leaf pivots around its stem.
    px = (-vy / length).astype(np.float32)
    py = (vx / length).astype(np.float32)
    phase = ((ax / w) * 1.7 + (ay / h)).astype(np.float32)
    phase[nearest == 0] = 0
    print(f"leaf parts {used}  branch px {int(branch.sum())}  reach {reach:.1f}")
    return vx, vy, px, py, phase, fade


def displacements(fields, t):
    s = fields["scale"]
    hair_w = fields["hair_w"]
    phase = fields["phase"]
    gust1 = float(raised(t, 0.30, 0.22))
    gust2 = float(raised(t, 0.74, 0.16))
    flutter = np.sin(2 * np.pi * 3 * t + phase)
    hair_dx = hair_w * (
        (1.7 * np.sin(2 * np.pi * t + phase) + 1.0 * np.sin(4 * np.pi * t + phase * 1.3)) * s
        + gust1 * (5.2 * s + 2.0 * s * flutter)
        + gust2 * (3.4 * s + 1.4 * s * flutter)
    )
    hair_dy = hair_w * (
        (-0.55 * s) * np.cos(2 * np.pi * t + phase)
        + (-0.35 * s) * gust1
        + (-0.22 * s) * gust2
    )

    head_b = float(raised(t, 0.45, 0.30))
    deg = 1.35 * head_b
    head_tx = 2.2 * s * head_b
    head_ty = 1.3 * s * head_b

    hand_b = float(raised(t, 0.66, 0.24))
    hand_tx = 4.6 * s * hand_b
    hand_ty = -2.4 * s * hand_b

    grow = float(0.15 * raised(t, 0.36, 0.34) + 0.07 * raised(t, 0.78, 0.16))
    k = grow / (1.0 + grow)
    sway = (
        (1.5 * s) * np.sin(2 * np.pi * t + fields["leaf_phase"])
        + (0.7 * s) * np.sin(4 * np.pi * t + fields["leaf_phase"])
    ) * np.clip(np.hypot(fields["grow_vx"], fields["grow_vy"]) / (38 * s), 0, 1.15)

    blink = (
        blink_amount(np.float32(t), 0.16)
        + blink_amount(np.float32(t), 0.50)
        + blink_amount(np.float32(t), 0.83)
    )
    blink = float(np.clip(blink, 0, 1))
    return hair_dx, hair_dy, deg, head_tx, head_ty, hand_tx, hand_ty, k, sway, blink


def warp(base, fields, t):
    hair_dx, hair_dy, deg, head_tx, head_ty, hand_tx, hand_ty, k, sway, blink = displacements(
        fields, t
    )
    sx = fields["xx"].copy()
    sy = fields["yy"].copy()

    # Leaves: visual growth is outward from the stem, so sample back toward it.
    sx -= fields["grow_vx"] * k + fields["sway_px"] * sway
    sy -= fields["grow_vy"] * k + fields["sway_py"] * sway

    hw = fields["hand_w"]
    sx -= hand_tx * hw
    sy -= hand_ty * hw

    ang = -np.deg2rad(deg)
    px, py = fields["pivot"]
    dx = sx - px
    dy = sy - py
    ca, sa = np.cos(ang), np.sin(ang)
    rx = px + dx * ca - dy * sa
    ry = py + dx * sa + dy * ca
    mw = fields["head_w"]
    sx = sx + (rx - sx) * mw - head_tx * mw
    sy = sy + (ry - sy) * mw - head_ty * mw

    sx -= hair_dx
    sy -= hair_dy

    out = np.empty_like(base)
    for c in range(3):
        map_coordinates(
            base[:, :, c],
            [sy, sx],
            order=1,
            mode="nearest",
            prefilter=False,
            output=out[:, :, c],
        )
    if blink > 0.012:
        out = apply_blink(out, fields, blink, eye_shift(fields, t))
    return out


def eye_shift(fields, t):
    """Where the rest-pose eye moves in the output, so the lid follows the head."""
    s = fields["scale"]
    head_b = float(raised(t, 0.45, 0.30))
    deg = 1.35 * head_b
    head_tx = 2.2 * s * head_b
    head_ty = 1.3 * s * head_b
    px, py = fields["pivot"]
    ecx, ecy, _, _ = fields["eye"]
    hw = float(fields["head_w"][int(np.clip(ecy, 0, fields["head_w"].shape[0] - 1)),
                                int(np.clip(ecx, 0, fields["head_w"].shape[1] - 1))])
    ang = np.deg2rad(deg)
    dx, dy = ecx - px, ecy - py
    ca, sa = np.cos(ang), np.sin(ang)
    x2 = px + dx * ca - dy * sa
    y2 = py + dx * sa + dy * ca
    return (x2 - ecx) * hw + head_tx * hw, (y2 - ecy) * hw + head_ty * hw


def apply_blink(frame, fields, amount, shift):
    """Cover the iris from the top with the skin just above it, and draw a lid line.

    This occludes the eye instead of stretching the line art.
    """
    if amount < 0.012:
        return frame
    s = fields["scale"]
    ecx = EYE_CX * s + shift[0]
    ecy = EYE_CY * s + shift[1]
    erx = EYE_RX * s
    ery = EYE_RY * s
    h, w = frame.shape[:2]
    y0 = max(0, int(ecy - ery - 8 * s))
    y1 = min(h, int(ecy + ery + 6 * s))
    x0 = max(0, int(ecx - erx - 4 * s))
    x1 = min(w, int(ecx + erx + 4 * s))
    roi = frame[y0:y1, x0:x1].astype(np.float32)
    rh, rw = roi.shape[:2]
    yy, xx = np.mgrid[y0 : y0 + rh, x0 : x0 + rw].astype(np.float32)

    nx = (xx - ecx) / erx
    ny = (yy - ecy) / ery
    oval = nx * nx + ny * ny
    # Solid across the iris, soft only at the rim.
    weight = np.clip((1.02 - oval) / 0.28, 0, 1).astype(np.float32)
    weight = weight * weight * (3.0 - 2.0 * weight)

    # Lid travels from the top of the iris to just past the lower lid.
    cover = (ecy - ery) + amount * (2.0 * ery + 1.5 * s)
    cover_w = np.clip((cover - yy) / (1.3 * s) + 0.5, 0, 1).astype(np.float32)

    skin_y = int(np.clip(round(ecy - ery - 4 * s), 0, h - 3))
    cols = frame[skin_y : skin_y + 3, x0:x1].astype(np.float32)
    skin = np.median(cols, axis=0)
    valid = skin.sum(1) >= 190 * 3
    # Carry real cheek color into dark columns (the eye's outer corner) so the
    # lid doesn't stop early and leave a vertical stroke.
    filled = np.arange(rw)
    last = -1
    for i in range(rw):
        if valid[i]:
            last = i
        filled[i] = last
    last = -1
    for i in range(rw - 1, -1, -1):
        if filled[i] < 0:
            filled[i] = last if last >= 0 else i
        else:
            last = filled[i]
    skin = skin[np.clip(filled, 0, rw - 1)]
    skin_img = np.repeat(skin[None, :, :], rh, axis=0)

    # Lighter blue bangs only. The darker iris still has to close.
    bangs = (roi[:, :, 2] > roi[:, :, 0] + 18) & (roi[:, :, 0] > 130) & (roi[:, :, 1] > 125)
    mask = weight * cover_w * np.where(bangs, 0.0, 1.0).astype(np.float32)

    mixed = roi * (1.0 - mask[..., None]) + skin_img * mask[..., None]

    ink = np.array([32, 40, 54], np.float32)
    lash_y = (ecy - ery * 0.55) + amount * (ery * 1.05)
    lash = np.exp(-0.5 * ((yy - lash_y) / (0.7 * s)) ** 2).astype(np.float32)
    # Taper the lid so it doesn't dead-end into the hair at the outer corner.
    taper = np.clip(1.05 - np.abs(nx) * 1.25, 0, 1).astype(np.float32)
    lash *= weight * taper * np.clip((amount - 0.25) / 0.5, 0, 1) * np.where(bangs, 0.0, 1.0).astype(np.float32)
    mixed = mixed * (1.0 - 0.88 * lash[..., None]) + ink * (0.88 * lash[..., None])

    out = frame.copy()
    out[y0:y1, x0:x1] = np.clip(mixed, 0, 255).astype(np.uint8)
    return out


def mask_preview(base, masks, fields):
    ov = base.copy()
    ov[masks["hair"]] = (70, 110, 230)
    ov[masks["leaf"]] = (30, 180, 50)
    ov[masks["flower"]] = (230, 60, 140)
    ov[masks["branch"]] = (150, 80, 30)
    ov[masks["hand"]] = (255, 150, 20)
    ecx, ecy, erx, ery = fields["eye"]
    yy, xx = np.mgrid[0 : base.shape[0], 0 : base.shape[1]]
    eye = ((xx - ecx) / erx) ** 2 + ((yy - ecy) / ery) ** 2 < 1
    ov[eye] = (255, 0, 0)
    return ov


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "preview"
    scale = 2 if mode == "render" else 1
    print(f"building scale {scale}")
    base, fields, masks = build(scale)
    preview = OUT_DIR / "preview"
    preview.mkdir(parents=True, exist_ok=True)

    if mode == "preview":
        Image.fromarray(mask_preview(base, masks, fields)).save(preview / "masks.png")
        # Blink shape, independent of the timeline, so the eye ellipse can be judged.
        strip = []
        ecx, ecy, erx, ery = fields["eye"]
        x0, x1 = int(ecx - 46), int(ecx + 46)
        y0, y1 = int(ecy - 40), int(ecy + 40)
        for amt in (0, 0.35, 0.7, 1):
            # Reuse warp's blink by temporarily calling a tiny local pinch via warp at a blink peak.
            frame = pinch_only(base, fields, amt)
            crop = frame[y0:y1, x0:x1]
            strip.append(np.asarray(Image.fromarray(crop).resize((crop.shape[1] * 3, crop.shape[0] * 3), Image.NEAREST)))
        Image.fromarray(np.concatenate(strip, axis=1)).save(preview / "blink_strip.png")

        times = {
            "00_rest": 0.0,
            "01_blink": 0.155,
            "02_gust": 0.30,
            "03_leaves": 0.36,
            "04_head": 0.45,
            "05_hand": 0.66,
            "06_late": 0.83,
        }
        rest = warp(base, fields, 0.0)
        sheet = []
        diffs = []
        for name, t in times.items():
            frame = rest if name == "00_rest" else warp(base, fields, t)
            Image.fromarray(frame).save(preview / f"{name}.png")
            diff = np.abs(frame.astype(np.int16) - rest.astype(np.int16)).sum(2)
            vis = np.clip(diff * 10, 0, 255).astype(np.uint8)
            Image.fromarray(vis).save(preview / f"diff_{name}.png")
            small = np.asarray(Image.fromarray(frame).resize((384, 216), Image.Resampling.LANCZOS))
            dsmall = np.asarray(Image.fromarray(vis).resize((384, 216), Image.Resampling.NEAREST))
            sheet.append(small)
            diffs.append(np.dstack([dsmall, dsmall, dsmall]))
            print(f"{name} t={t:.3f} maxdiff {int(diff.max())} meandiff {diff.mean():.2f}")
        Image.fromarray(np.concatenate(sheet, axis=0)).save(preview / "sheet.png")
        Image.fromarray(np.concatenate(diffs, axis=0)).save(preview / "diffs.png")

        def pair(box, t, name):
            x0, y0, x1, y1 = box
            a = rest[y0:y1, x0:x1]
            b = warp(base, fields, t)[y0:y1, x0:x1]
            zoom = 2
            aa = np.asarray(Image.fromarray(a).resize((a.shape[1] * zoom, a.shape[0] * zoom), Image.NEAREST))
            bb = np.asarray(Image.fromarray(b).resize((b.shape[1] * zoom, b.shape[0] * zoom), Image.NEAREST))
            Image.fromarray(np.concatenate([aa, bb], axis=1)).save(preview / name)

        pair((20, 400, 280, 570), 0.36, "zoom_leaves.png")
        pair((250, 70, 560, 220), 0.30, "zoom_hair.png")
        pair((660, 330, 1000, 560), 0.66, "zoom_hand.png")
        pair((430, 240, 540, 330), 0.50, "zoom_blink_head.png")
        # Seam: t=0 and t=1 must be the same image.
        end = warp(base, fields, 1.0)
        seam = np.abs(end.astype(np.int16) - rest.astype(np.int16)).max()
        print("seam max", int(seam))
        return

    if mode == "render":
        n = FPS * SECONDS
        sys.path.insert(0, str(DEPS))
        import imageio_ffmpeg

        exe = imageio_ffmpeg.get_ffmpeg_exe()
        out = OUT_DIR / "mycoto-idle-loop.mp4"
        h, w = base.shape[:2]
        cmd = [
            exe, "-y",
            "-f", "rawvideo", "-vcodec", "rawvideo",
            "-s", f"{w}x{h}", "-pix_fmt", "rgb24", "-r", str(FPS),
            "-i", "-",
            "-an",
            "-c:v", "libx264", "-pix_fmt", "yuv420p",
            "-crf", "16", "-preset", "medium",
            "-movflags", "+faststart",
            str(out),
        ]
        log = open(preview / "ffmpeg.log", "w")
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=log, stderr=log)
        try:
            for i in range(n):
                t = i / n
                frame = warp(base, fields, t)
                proc.stdin.write(frame.tobytes())
                if i % FPS == 0:
                    print(f"frame {i}/{n}")
        finally:
            proc.stdin.close()
            code = proc.wait()
            log.close()
        if code != 0:
            print(Path(preview / "ffmpeg.log").read_text()[-2000:])
            raise SystemExit(code)
        print("wrote", out, "bytes", out.stat().st_size)
        return

    raise SystemExit(f"unknown mode {mode}")


def pinch_only(base, fields, amount):
    """Blink the eye on the still painting, for checking the ellipse."""
    return apply_blink(base, fields, amount, (0.0, 0.0))


if __name__ == "__main__":
    main()
