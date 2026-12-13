#!/usr/bin/env python3
"""Generate extension icons (SVG + PNG) without external dependencies.

The PNG is written by hand (zlib + struct) so the repo needs no image tooling
to rebuild icons. Run from the extension directory:

    python3 scripts/generate_icon.py

Outputs: media/icon.svg and media/icon.png (128x128).
"""
from __future__ import annotations

import struct
import zlib
from pathlib import Path

SIZE = 128
BG = (30, 41, 59)        # slate-800
ACCENT = (251, 146, 60)  # orange-400 (the "bug" highlight)
LENS = (226, 232, 240)   # slate-200 (magnifier ring)
STACK_COLORS = [
    (56, 189, 248),   # sky-400
    (167, 139, 250),  # violet-400
    (74, 222, 128),   # green-400
]


def svg() -> str:
    bars = []
    for i, color in enumerate(STACK_COLORS):
        y = 30 + i * 16
        bars.append(
            f'<rect x="22" y="{y}" width="{64 - i * 10}" height="9" rx="4.5" '
            f'fill="rgb{color}"/>'
        )
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}">
  <rect width="{SIZE}" height="{SIZE}" rx="26" fill="rgb{BG}"/>
  {''.join(bars)}
  <circle cx="84" cy="84" r="17" fill="none" stroke="rgb{LENS}" stroke-width="7"/>
  <line x1="96" y1="96" x2="110" y2="110" stroke="rgb{LENS}" stroke-width="9" stroke-linecap="round"/>
  <circle cx="84" cy="84" r="5" fill="rgb{ACCENT}"/>
</svg>
"""


# --- PNG rasterization -----------------------------------------------------


class Canvas:
    def __init__(self, size: int):
        self.size = size
        # Each pixel: (r, g, b, a)
        self.pixels = [[(0, 0, 0, 0) for _ in range(size)] for _ in range(size)]

    def set(self, x: int, y: int, color, alpha: float = 1.0):
        if 0 <= x < self.size and 0 <= y < self.size:
            r, g, b = color
            if alpha >= 1.0:
                self.pixels[y][x] = (r, g, b, 255)
            else:
                pr, pg, pb, pa = self.pixels[y][x]
                self.pixels[y][x] = (
                    int(r * alpha + pr * (1 - alpha)),
                    int(g * alpha + pg * (1 - alpha)),
                    int(b * alpha + pb * (1 - alpha)),
                    min(255, int(255 * alpha + pa * (1 - alpha))),
                )

    def fill_rounded_rect(self, x0, y0, x1, y1, radius, color):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                # 2x2 supersampled rounded-corner test.
                inside = True
                for sy in (0.25, 0.75):
                    for sx in (0.25, 0.75):
                        px, py = x + sx, y + sy
                        cx = min(max(px, x0 + radius), x1 - radius)
                        cy = min(max(py, y0 + radius), y1 - radius)
                        if (px - cx) ** 2 + (py - cy) ** 2 > radius**2:
                            inside = False
                if inside:
                    self.set(x, y, color)

    def fill_circle(self, cx, cy, r, color):
        rr = r * r
        for y in range(int(cy - r) - 1, int(cy + r) + 2):
            for x in range(int(cx - r) - 1, int(cx + r) + 2):
                d = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2
                if d <= rr:
                    self.set(x, y, color)
                elif d <= rr + 2 * r:  # 1px antialias band
                    self.set(x, y, color, alpha=max(0.0, 1 - (d - rr) / (2 * r)))

    def ring(self, cx, cy, r_out, r_in, color):
        for y in range(int(cy - r_out) - 1, int(cy + r_out) + 2):
            for x in range(int(cx - r_out) - 1, int(cx + r_out) + 2):
                d = ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) ** 0.5
                if r_in <= d <= r_out:
                    self.set(x, y, color)
                elif d < r_in and r_in - d < 1:
                    self.set(x, y, color, alpha=r_in - d)
                elif d > r_out and d - r_out < 1:
                    self.set(x, y, color, alpha=1 - (d - r_out))

    def thick_line(self, x0, y0, x1, y1, width, color):
        steps = int(max(abs(x1 - x0), abs(y1 - y0)) * 3) + 1
        half = width / 2
        for i in range(steps + 1):
            t = i / steps
            cx, cy = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            self.fill_circle(cx, cy, half, color)

    def to_png(self) -> bytes:
        raw = bytearray()
        for row in self.pixels:
            raw.append(0)  # filter: none
            for r, g, b, a in row:
                raw += bytes((r, g, b, a))

        def chunk(tag: bytes, data: bytes) -> bytes:
            return (
                struct.pack(">I", len(data))
                + tag
                + data
                + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
            )

        ihdr = struct.pack(">IIBBBBB", self.size, self.size, 8, 6, 0, 0, 0)
        return (
            b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", ihdr)
            + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
            + chunk(b"IEND", b"")
        )


def main() -> None:
    out_dir = Path(__file__).resolve().parent.parent / "media"
    out_dir.mkdir(parents=True, exist_ok=True)

    (out_dir / "icon.svg").write_text(svg())

    canvas = Canvas(SIZE)
    canvas.fill_rounded_rect(0, 0, SIZE - 1, SIZE - 1, 26, BG)
    for i, color in enumerate(STACK_COLORS):
        y = 30 + i * 16
        width = 64 - i * 10
        canvas.fill_rounded_rect(22, y, 22 + width, y + 8, 4, color)
    canvas.ring(84, 84, 20.5, 13.5, LENS)
    canvas.thick_line(97, 97, 109, 109, 9, LENS)
    canvas.fill_circle(84, 84, 5, ACCENT)

    (out_dir / "icon.png").write_bytes(canvas.to_png())
    print(f"wrote {out_dir / 'icon.svg'} and {out_dir / 'icon.png'} ({SIZE}x{SIZE})")


if __name__ == "__main__":
    main()