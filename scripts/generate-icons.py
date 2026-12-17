#!/usr/bin/env python3
"""Launcher and splash images from assets/avatars/grok.png.

Legacy icons: black ball centered on a warm amber gradient with ~20% padding.
Adaptive foreground: transparent, ball inside the inner 66% safe zone.
Adaptive background color is the solid warm tone written to
values/ic_launcher_background.xml. Master icon: resources/icon.png (512).
"""

import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "avatars", "grok.png")
RES = os.path.join(ROOT, "android", "app", "src", "main", "res")
MASTER = os.path.join(ROOT, "resources", "icon.png")

# Warm office amber. Solid used for the adaptive background resource.
TOP = (0xE9, 0xC4, 0x6A, 255)
BOTTOM = (0xF4, 0xA2, 0x61, 255)
SOLID = (0xF2, 0xC3, 0x8B, 255)  # #F2C38B

LEGACY = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}
FOREGROUND = {
    "mipmap-mdpi": 108,
    "mipmap-hdpi": 162,
    "mipmap-xhdpi": 216,
    "mipmap-xxhdpi": 324,
    "mipmap-xxxhdpi": 432,
}


def load_ball():
    im = Image.open(SRC).convert("RGBA")
    bbox = im.split()[-1].getbbox()
    if not bbox:
        raise SystemExit("grok.png has no visible pixels")
    return im.crop(bbox)


def gradient(size, top=TOP, bottom=BOTTOM):
    img = Image.new("RGBA", (size, size))
    px = img.load()
    span = max(size - 1, 1)
    for y in range(size):
        t = y / span
        row = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(4))
        for x in range(size):
            px[x, y] = row
    return img


def fit_ball(ball, canvas_size, content_ratio):
    content = max(1, int(round(canvas_size * content_ratio)))
    resized = ball.resize((content, content), Image.Resampling.LANCZOS)
    offset = (canvas_size - content) // 2
    return resized, offset


def legacy_icon(ball, size, round_mask=False):
    canvas = gradient(size)
    # ~20% padding on each side → ball occupies the inner 60%.
    resized, offset = fit_ball(ball, size, 0.60)
    canvas.paste(resized, (offset, offset), resized)
    if round_mask:
        scale = 4
        big = size * scale
        mask = Image.new("L", (big, big), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, big - 1, big - 1), fill=255)
        mask = mask.resize((size, size), Image.Resampling.LANCZOS)
        canvas.putalpha(mask)
    return canvas


def foreground_icon(ball, size):
    # Adaptive safe zone is the inner 66%. Keep the ball inside it.
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    resized, offset = fit_ball(ball, size, 0.62)
    canvas.paste(resized, (offset, offset), resized)
    return canvas


def solid(size, color=SOLID):
    return Image.new("RGBA", (size, size), color)


def replace_splash(path):
    with Image.open(path) as im:
        size = im.size
    Image.new("RGBA", size, SOLID).save(path, "PNG")


def main():
    ball = load_ball()
    os.makedirs(os.path.join(ROOT, "resources"), exist_ok=True)
    legacy_icon(ball, 512).convert("RGB").save(MASTER, "PNG")

    for folder, size in LEGACY.items():
        dest = os.path.join(RES, folder)
        os.makedirs(dest, exist_ok=True)
        legacy_icon(ball, size).convert("RGB").save(
            os.path.join(dest, "ic_launcher.png"), "PNG"
        )
        legacy_icon(ball, size, round_mask=True).save(
            os.path.join(dest, "ic_launcher_round.png"), "PNG"
        )

    for folder, size in FOREGROUND.items():
        dest = os.path.join(RES, folder)
        os.makedirs(dest, exist_ok=True)
        foreground_icon(ball, size).save(
            os.path.join(dest, "ic_launcher_foreground.png"), "PNG"
        )

    values = os.path.join(RES, "values")
    os.makedirs(values, exist_ok=True)
    bg_xml = os.path.join(values, "ic_launcher_background.xml")
    with open(bg_xml, "w", encoding="utf-8") as fh:
        fh.write(
            """<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#F2C38B</color>
</resources>
"""
        )

    # Optional: flatten Capacitor splash art to the same warm solid.
    for dirpath, _dirs, files in os.walk(RES):
        for name in files:
            if name == "splash.png":
                replace_splash(os.path.join(dirpath, name))

    print("wrote", MASTER)


if __name__ == "__main__":
    main()
