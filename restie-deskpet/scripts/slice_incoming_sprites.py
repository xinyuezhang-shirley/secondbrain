#!/usr/bin/env python3
"""Slice GPT sprite strips into transparent frames and named room objects."""

from __future__ import annotations

import json
from collections import deque
from pathlib import Path

from PIL import Image
import numpy as np

ASSETS = Path("/Users/shirleyzhang/.cursor/projects/Users-shirleyzhang-Desktop-Projects-mycoto/assets")
ROOT = Path("/Users/shirleyzhang/Desktop/Projects/Second Brain/restie-deskpet")
INCOMING = ROOT / "art/incoming"
SPRITES = ROOT / "Sources/LumiPet/Resources/room/sprites"
CANVAS = (280, 360)

# Character strips: evenly spaced figures on a white field.
STRIPS = {
    "sit_down": (
        "exec-ba89c787-127e-4319-a6e2-551218a2c18e-5bc3842d-1278-4939-9d07-ad2cc9e21ffd.png",
        2,
        True,  # reverse so stand → sit
    ),
    "get_in_bed": (
        "exec-26ad4201-0d5a-4fa4-b780-be8bf32eb9de-4248faa8-0d61-4654-936b-a030bbbf2d69.png",
        3,
        False,
    ),
    "journal": (
        "exec-5bd39bd2-3ee7-4633-99a6-3510fe3a85d7-ddaf247b-76d2-4648-a323-2058efd8e1d7.png",
        3,
        False,
    ),
    "flustered": (
        "exec-4b65c8b9-966b-4a9e-b211-f5bea1b5c6a6-daade292-4661-490a-a38e-438b577038e9.png",
        3,
        False,
    ),
    "idle_front": (
        "exec-15268e9d-a838-4170-a86a-d568b0433703-184505ea-3324-4912-8a68-ce02333db58a.png",
        3,
        False,
    ),
    "window_gaze": (
        "exec-601b43eb-4b69-405a-8138-875884b7d38f-288ae36a-a766-4436-99a4-379e06a275a9.png",
        2,
        False,
    ),
    "wave": (
        "exec-59c6feb5-4ab3-4d5f-9fd7-7062d027a031-96f78f45-4cff-41e6-b54a-2eca80aa1ac5.png",
        3,
        False,
    ),
    "happy": (
        "exec-2748fba9-3d83-4fc1-bda9-baad3f747937-073934d0-3b34-477e-850c-b516179ac45c.png",
        3,
        False,
    ),
    "curtains": (
        "exec-64020db6-9258-466d-a858-727a81a21b5c-fd89cd2c-3545-448a-a20c-6bd106111696.png",
        3,
        False,
    ),
    "stretch": (
        "exec-85064d60-518d-4638-a541-dd37e9d3519e-6acb4713-86dc-4961-af8d-c27515b5afa5.png",
        3,
        False,
    ),
    "tea": (
        "exec-aa35a21b-ce43-4fa3-93db-447d00f6b4a6-4ebb5c7c-fe5f-4db6-8cae-089ce1fe8c14.png",
        3,
        False,
    ),
    "water_plant": (
        "exec-b988a921-8224-42b5-8527-e9b22c8ac3c5-44bc404d-cacc-43d3-88bf-08445e7b9613.png",
        4,
        False,
    ),
    "type_back": (
        "exec-04819180-b0a4-4f70-876b-ee1e6e015e59-dc78e4c8-0b89-4f40-889d-fb4fe1d99aa7.png",
        4,
        False,
    ),
    "sleep_turn": (
        "exec-b7ae0868-3d19-4bab-b45e-36accda7c18e-276ec537-69a3-455e-afda-c510910c3be3.png",
        3,
        False,
    ),
    "read_stand": (
        "exec-a327be1f-fc20-4943-925e-67985e8816f6-ded4b616-11e9-4ec0-91f9-cf3c24e310c3.png",
        3,
        False,
    ),
    "sleep_bed": (
        "exec-b592cf89-9964-484f-89f3-80e5bb27730f-d9a070d8-5092-44cb-a931-1da17d0bdfb3.png",
        2,
        False,
    ),
    "music": (
        "exec-80972528-baa5-45fc-ad69-0a04481e9d7d-efdb77d6-87f4-49b3-8df0-4a5eaa7fe891.png",
        3,
        False,
    ),
    "tidy": (
        "exec-cf16b9e7-c66e-4e81-a3bd-9d3cb0e679ba-3b597e1c-aa38-47d6-a4f5-059b234f6408.png",
        3,
        False,
    ),
    "sit_rug": (
        "exec-f4fb9bb5-72fc-4844-9d18-a86b3f0efa31-f4c23411-3111-47eb-884a-5ad47989fe7f.png",
        3,
        False,
    ),
    "read_bed": (
        "exec-f636b173-cd0e-437c-a4d9-438001976391-51c2ef9d-b363-443f-a94d-f5678323db5f.png",
        3,
        False,
    ),
    "sketch": (
        "exec-e4bbc1a3-f6af-470d-900b-d1087c8295ec-0a427764-7c6a-4b2c-bd6a-6f5fefaa7aa9.png",
        3,
        False,
    ),
    "check_mail": (
        "exec-e26ab343-9c7a-4045-91a3-17b02a4b9910-bbca588a-4f37-4153-87f4-e38e47c713b9.png",
        3,
        False,
    ),
    "think": (
        "exec-e7bf879e-e432-4e8d-8512-0e589d94d6ef-cd74c4e3-7b5d-49f7-9182-2381975731c3.png",
        3,
        False,
    ),
}

OBJECTS = {
    "room_pendant_on.png": "exec-2b0df90e-dcfa-42c4-80de-e3ec64131869-7afa6023-f772-4e61-bc2b-f537eb571a65.png",
    "room_bed_unmade.png": "exec-4c0ea2c8-e9d1-459f-979e-fa9fde01cc45-3e413834-effc-4413-aa6e-56706e0fd01d.png",
    "room_plant_thirsty.png": "exec-151bd42a-0350-484d-99c8-4c7e179b7d92-c7eff253-24d9-4145-a25f-4fd221973c1a.png",
    "room_watering_can.png": "exec-999f8788-3a2f-40bf-8db9-305ec961e063-2c9801fd-1a0a-4fd9-ab4b-d4570ac953d9.png",
    "room_plant_healthy.png": "exec-5921d42f-57a3-4d04-9ac5-ebfb7fced7b5-1abf7a47-2779-480a-8bce-bd1e65daedaa.png",
    "room_plant_bloom.png": "exec-9974b50a-d7e4-46c6-bfab-fd1e39e3aefe-68918627-4702-459f-82a6-419b0f14ef7d.png",
    "room_window_open.png": "exec-c1a179be-ff13-4cd1-93ee-156f0de719b0-4b265c2a-a3d3-4041-bf02-ce59d6c553c2.png",
    "room_monitor_off.png": "exec-a7a7f3f8-fd69-4452-b9ba-57e64d6fb840-e0e2fc69-640a-4666-afc8-fd96025cc13b.png",
    "room_clock_face.png": "exec-cdca93bc-0103-49bf-885a-10bd96df64d8-378dc859-763e-42f0-bb47-c918cee14499.png",
    "room_lamp_on.png": "exec-cbb2fd27-7421-4921-8668-126946247a68-60d5382d-1a14-4603-a372-12e00cb45356.png",
    "room_curtains_closed.png": "exec-be7e7c6e-292e-48be-aa64-08042a5b70e7-303bf3f8-86c6-455b-8a63-a4651c284186.png",
    "room_door_open.png": "exec-48bcb46f-c80c-4d81-b554-43367d237741-a04c9ed5-a3bf-4656-999c-288715143521.png",
}

EMOTE_SRC = "exec-244cd3c6-8dae-4a3b-8b54-6d514f73f760-2f34e89f-4797-4845-bbbe-75b0f6c1799f.png"
EMOTE_IDS = ["zzz", "note", "heart", "bang", "question", "sweat", "bulb", "think", "steam", "droplet"]


def flood_knock_white(im: Image.Image, thresh: int = 246) -> Image.Image:
    """Make background white transparent without eating interior whites (shirt, pillow)."""
    rgba = np.array(im.convert("RGBA"))
    h, w = rgba.shape[:2]
    rgb = rgba[:, :, :3].astype(np.int16)
    near = (rgb.min(axis=2) >= thresh - 8) & (rgb.max(axis=2) >= thresh)
    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if near[y, x]:
                q.append((x, y))
                visited[y, x] = True
    for y in range(h):
        for x in (0, w - 1):
            if near[y, x] and not visited[y, x]:
                q.append((x, y))
                visited[y, x] = True
    while q:
        x, y = q.popleft()
        rgba[y, x, 3] = 0
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h and not visited[ny, nx] and near[ny, nx]:
                visited[ny, nx] = True
                q.append((nx, ny))
    # Soften leftover pale fringe next to cleared pixels.
    alpha = rgba[:, :, 3]
    pale = (rgb.min(axis=2) >= thresh - 18) & (alpha > 0)
    # only drop pale pixels that touch transparency
    from scipy import ndimage  # optional; fallback below

    try:
        touch = ndimage.binary_dilation(alpha == 0, iterations=1)
        rgba[pale & touch, 3] = 0
    except Exception:
        pass
    return Image.fromarray(rgba)


def flood_knock_white_simple(im: Image.Image, thresh: int = 246) -> Image.Image:
    rgba = np.array(im.convert("RGBA"))
    h, w = rgba.shape[:2]
    rgb = rgba[:, :, :3].astype(np.int16)
    near = (rgb.min(axis=2) >= thresh - 8) & (rgb.max(axis=2) >= thresh)
    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if near[y, x]:
                q.append((x, y))
                visited[y, x] = True
    for y in range(h):
        for x in (0, w - 1):
            if near[y, x] and not visited[y, x]:
                q.append((x, y))
                visited[y, x] = True
    while q:
        x, y = q.popleft()
        rgba[y, x, 3] = 0
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h and not visited[ny, nx] and near[ny, nx]:
                visited[ny, nx] = True
                q.append((nx, ny))
    return Image.fromarray(rgba)


def opaque_cols(im: Image.Image) -> np.ndarray:
    a = np.array(im)[:, :, 3] > 18
    return a.any(axis=0)


def split_columns(im: Image.Image, expected: int) -> list[Image.Image]:
    cols = opaque_cols(im)
    runs: list[tuple[int, int]] = []
    start = None
    for i, on in enumerate(cols):
        if on and start is None:
            start = i
        if not on and start is not None:
            runs.append((start, i - 1))
            start = None
    if start is not None:
        runs.append((start, len(cols) - 1))
    # Merge tiny dust runs into neighbors.
    cleaned: list[tuple[int, int]] = []
    for a, b in runs:
        if b - a < 6:
            continue
        if cleaned and a - cleaned[-1][1] < 8:
            cleaned[-1] = (cleaned[-1][0], b)
        else:
            cleaned.append((a, b))
    runs = cleaned
    if expected and len(runs) != expected:
        # Fall back to even slices if clustering failed.
        w, h = im.size
        runs = []
        slot = w / expected
        for i in range(expected):
            x0 = int(i * slot)
            x1 = int((i + 1) * slot) - 1
            runs.append((x0, x1))
    frames = []
    for x0, x1 in runs:
        crop = im.crop((max(0, x0 - 2), 0, min(im.size[0], x1 + 3), im.size[1]))
        box = crop.getbbox()
        if box:
            crop = crop.crop(box)
        frames.append(crop)
    return frames


def pad_to_canvas(im: Image.Image, canvas: tuple[int, int] = CANVAS) -> Image.Image:
    cw, ch = canvas
    src = im
    # Scale down if a figure is wider/taller than the canvas (shouldn't happen).
    if src.size[0] > cw - 8 or src.size[1] > ch - 4:
        scale = min((cw - 8) / src.size[0], (ch - 4) / src.size[1])
        nw = max(1, int(src.size[0] * scale))
        nh = max(1, int(src.size[1] * scale))
        src = src.resize((nw, nh), Image.NEAREST)
    out = Image.new("RGBA", canvas, (0, 0, 0, 0))
    x = (cw - src.size[0]) // 2
    y = ch - src.size[1]
    out.paste(src, (x, max(0, y)), src)
    return out


def save_png(im: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path)


def copy_strip(src_name: str, dest: Path) -> None:
    src = ASSETS / src_name
    dest.parent.mkdir(parents=True, exist_ok=True)
    Image.open(src).save(dest)


def main() -> None:
    INCOMING.mkdir(parents=True, exist_ok=True)
    SPRITES.mkdir(parents=True, exist_ok=True)
    manifest: dict = {"canvas": {"width": CANVAS[0], "height": CANVAS[1]}, "animations": {}, "objects": [], "emotes": []}

    for name, (src_name, count, reverse) in STRIPS.items():
        raw = Image.open(ASSETS / src_name)
        copy_strip(src_name, INCOMING / f"mycoto_{name}.png")
        knocked = flood_knock_white_simple(raw)
        frames = split_columns(knocked, count)
        if reverse:
            frames = list(reversed(frames))
        saved = []
        for i, frame in enumerate(frames, 1):
            padded = pad_to_canvas(frame)
            dest = SPRITES / f"mycoto_{name}_{i}.png"
            save_png(padded, dest)
            save_png(padded, INCOMING / "frames" / f"mycoto_{name}_{i}.png")
            saved.append(dest.name)
        if name == "sit_down" and len(frames) >= 2:
            # stand_up is the reverse: sit → stand
            for i, frame in enumerate(reversed(frames), 1):
                padded = pad_to_canvas(frame)
                dest = SPRITES / f"mycoto_stand_up_{i}.png"
                save_png(padded, dest)
                save_png(padded, INCOMING / "frames" / f"mycoto_stand_up_{i}.png")
        manifest["animations"][name] = {"frames": saved, "source": src_name}

    # Extra sit/stand front pair as idle_side helper (not required).
    extra_sit = "exec-0e0f40d6-926c-4b21-aee6-06cebed2da0e-e7d7ced0-b005-4f3a-99b2-b84f0c79f720.png"
    extra = split_columns(flood_knock_white_simple(Image.open(ASSETS / extra_sit)), 2)
    if extra:
        save_png(pad_to_canvas(extra[0]), SPRITES / "mycoto_idle_side_1.png")
        if len(extra) > 1:
            save_png(pad_to_canvas(extra[1]), SPRITES / "mycoto_idle_side_2.png")
        copy_strip(extra_sit, INCOMING / "mycoto_sit_stand_front.png")

    emotes = split_columns(flood_knock_white_simple(Image.open(ASSETS / EMOTE_SRC)), 10)
    copy_strip(EMOTE_SRC, INCOMING / "mycoto_emotes.png")
    for i, (eid, frame) in enumerate(zip(EMOTE_IDS, emotes)):
        # Keep emotes small; don't pad to body canvas.
        box = frame.getbbox() or (0, 0, frame.size[0], frame.size[1])
        crop = frame.crop(box)
        dest = SPRITES / f"emote_{eid}.png"
        save_png(crop, dest)
        save_png(crop, INCOMING / "frames" / f"emote_{eid}.png")
        manifest["emotes"].append(eid)

    for dest_name, src_name in OBJECTS.items():
        knocked = flood_knock_white_simple(Image.open(ASSETS / src_name))
        box = knocked.getbbox()
        crop = knocked.crop(box) if box else knocked
        save_png(crop, SPRITES / dest_name)
        save_png(crop, INCOMING / dest_name)
        copy_strip(src_name, INCOMING / f"raw_{dest_name}")
        manifest["objects"].append(dest_name)
        if dest_name == "room_plant_thirsty.png":
            save_png(crop, SPRITES / "room_plant_droopy.png")
            save_png(crop, INCOMING / "room_plant_droopy.png")
            manifest["objects"].append("room_plant_droopy.png")

    (INCOMING / "incoming-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps({k: (len(v) if isinstance(v, list) else {n: len(d.get("frames", [])) for n, d in v.items()}) for k, v in manifest.items() if k != "canvas"}, indent=2))
    print("canvas", CANVAS)
    print("wrote", SPRITES)


if __name__ == "__main__":
    main()
