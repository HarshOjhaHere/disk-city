"""Draws the Disk City app icon (a pixel tower on a little island) as a 1024x1024 PNG.

Usage: python make_icon.py <out.png>   then: npx tauri icon <out.png>
No libraries needed: it writes the PNG by hand.
"""
import struct, sys, zlib

N = 32
img = [[None] * N for _ in range(N)]


def hexc(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,)


def put(x, y, c):
    if 0 <= x < N and 0 <= y < N:
        img[y][x] = hexc(c)


def diamond(cx, cy, hw, hh, col):
    for y in range(N):
        for x in range(N):
            if abs(x + .5 - cx) / hw + abs(y + .5 - cy) / hh <= 1:
                put(x, y, col)


# water, sand, grass island
diamond(16, 23.5, 15.5, 7.8, "#2c6fbd")
diamond(16, 23.5, 12.5, 6.3, "#e9d9a6")
diamond(16, 22.5, 11.5, 5.8, "#5fae4f")
diamond(16, 22, 10.5, 5.2, "#7cc36a")

# tower: base corners left (9,22) front (16,25.5) right (23,22) back (16,18.5), height H
H = 15
for x in range(9, 16):
    base = 22 + (x - 9) / 2
    for y in range(int(base - H), int(base) + 1):
        put(x, y, "#46699c")
for x in range(16, 23):
    base = 25.5 - (x - 16) / 2
    for y in range(int(base - H), int(base) + 1):
        put(x, y, "#6f99d0")
diamond(16, 22 - H, 7.2, 3.7, "#9cc9f0")
# windows
for x in range(10, 16, 2):
    base = 22 + (x - 9) / 2
    for y in range(int(base - H) + 3, int(base) - 1, 3):
        put(x, y, "#ffe39a" if (x + y) % 5 == 0 else "#2e4a74")
for x in range(17, 23, 2):
    base = 25.5 - (x - 16) / 2
    for y in range(int(base - H) + 3, int(base) - 1, 3):
        put(x, y, "#ffe39a" if (x * 3 + y) % 7 == 0 else "#2e4a74")
# antenna with a red light
for y in range(1, 6):
    put(16, y, "#22211c")
put(16, 0, "#e0403a")
# edge outline on the front corner
for y in range(int(25.5 - H), 26):
    put(16, y, "#d6ecff")

S = 32
raw = b""
for y in range(N * S):
    row = b"\x00"
    for x in range(N):
        c = img[y // S][x] or (0, 0, 0, 0)
        row += bytes(c) * S
    raw += row


def chunk(t, d):
    return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)


png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", N * S, N * S, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
with open(sys.argv[1] if len(sys.argv) > 1 else "app-icon.png", "wb") as f:
    f.write(png)
print("icon written")
