"""Generate app icons for the Block Planer timetable PWA (no text, no personal data)."""
from PIL import Image, ImageDraw
import os

S = 1024
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "icons")
os.makedirs(OUT, exist_ok=True)


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


img = Image.new("RGB", (S, S))
draw = ImageDraw.Draw(img)

# Warm white gradient background
top = (255, 251, 246)
bot = (255, 233, 219)
for y in range(S):
    draw.line([(0, y), (S, y)], fill=lerp(top, bot, y / (S - 1)))

# Timetable-block motif: 3 columns x 11 rows
col_x = [196, 420, 644]
col_w = 178
row_top = 200
unit = 46
gap = 12
pitch = unit + gap  # 58

blocks = {
    (0, 0, 4): "#C9BCF4",   # lavender
    (0, 5, 1): "#FFE08A",   # butter
    (0, 7, 3): "#9EDFC7",   # mint
    (1, 0, 1): "#FFB9A6",   # peach
    (1, 2, 4): "#FF6F55",   # coral (focal)
    (1, 7, 1): "#A9D2F5",   # sky
    (1, 9, 1): "#F7B2D4",   # rose
    (2, 0, 2): "#FFD98A",   # butter
    (2, 3, 4): "#A9D2F5",   # sky
    (2, 8, 2): "#C9BCF4",   # lavender
}

for (c, r, span), color in blocks.items():
    x0 = col_x[c]
    y0 = row_top + r * pitch
    y1 = y0 + span * unit + (span - 1) * gap
    draw.rounded_rectangle([x0, y0, x0 + col_w, y1], radius=26, fill=color)

# White check badge on the focal coral block
cx = col_x[1] + col_w // 2
cy = row_top + 2 * pitch + (4 * unit + 3 * gap) // 2
rr = 38
draw.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill="#FFFFFF")
draw.line([(cx - 15, cy + 1), (cx - 4, cy + 12), (cx + 17, cy - 12)], fill="#FF6F55", width=12, joint="curve")
for pt in [(cx - 15, cy + 1), (cx + 17, cy - 12)]:
    draw.ellipse([pt[0] - 6, pt[1] - 6, pt[0] + 6, pt[1] + 6], fill="#FF6F55")

for size, name in [(512, "icon-512.png"), (192, "icon-192.png"), (180, "apple-touch-icon.png"), (32, "favicon-32.png")]:
    out = img.resize((size, size), Image.LANCZOS)
    out.save(os.path.join(OUT, name), "PNG", optimize=True)
    print("saved", name, size)

# 1024 master kept for future regeneration
img.save(os.path.join(OUT, "icon-1024.png"), "PNG", optimize=True)
