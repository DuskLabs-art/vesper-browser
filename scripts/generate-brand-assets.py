"""Generate Vesper's mark and desktop icons from the supplied logo geometry.

The points follow the V and four-point star in the supplied dark logo image.
Requires Pillow. Run from any directory with python scripts/generate-brand-assets.py.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
BUILD = ROOT / "build"
TAURI = ROOT / "src-tauri" / "icons"
for directory in (PUBLIC, BUILD, TAURI):
    directory.mkdir(parents=True, exist_ok=True)

V = [(553, 280), (605, 280), (688, 438), (771, 280), (823, 280), (712, 488), (663, 488)]
STAR = [(688, 281), (696, 303), (718, 311), (696, 319), (688, 341), (680, 319), (658, 311), (680, 303)]
ORIGIN = (528, 224)
SIZE = 320

def draw_mark(size=1024):
    scale = size / SIZE
    image = Image.new("RGBA", (size, size))
    draw = ImageDraw.Draw(image)
    def points(poly):
        return [((x-ORIGIN[0])*scale, (y-ORIGIN[1])*scale) for x,y in poly]
    draw.polygon(points(V), fill="#f0e9dc")
    draw.polygon(points(STAR), fill="#dba363")
    return image

mark = draw_mark(2048).resize((1024, 1024), Image.Resampling.LANCZOS)
mark.save(PUBLIC / "vesper-mark.png")
svg = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="528 224 320 320">
  <path fill="#f0e9dc" d="M553 280H605L688 438 771 280H823L712 488H663Z"/>
  <path fill="#dba363" d="M688 281 696 303 718 311 696 319 688 341 680 319 658 311 680 303Z"/>
</svg>
'''
(PUBLIC / "vesper-mark.svg").write_text(svg, encoding="utf-8")

def app_icon(size):
    # Supersample the rounded background and symbol for small taskbar sizes.
    n = 1024
    bg = Image.new("RGBA", (n, n))
    d = ImageDraw.Draw(bg)
    d.rounded_rectangle((24, 24, n-24, n-24), radius=220, fill="#171c20")
    d.rounded_rectangle((26, 26, n-26, n-26), radius=218, outline="#343a3d", width=4)
    emblem = mark.resize((850, 850), Image.Resampling.LANCZOS)
    bg.alpha_composite(emblem, ((n-850)//2, (n-850)//2))
    return bg.resize((size, size), Image.Resampling.LANCZOS)

icon = app_icon(1024)
icon.save(PUBLIC / "vesper-app-icon.png")
icon.save(BUILD / "icon.ico", sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
icon.save(BUILD / "icon.icns")
for name, size in {"32x32.png":32, "128x128.png":128, "128x128@2x.png":256, "icon.png":512,
                   "Square107x107Logo.png":107, "Square142x142Logo.png":142,
                   "Square150x150Logo.png":150, "Square284x284Logo.png":284,
                   "Square30x30Logo.png":30, "Square310x310Logo.png":310,
                   "Square44x44Logo.png":44, "Square71x71Logo.png":71,
                   "Square89x89Logo.png":89, "StoreLogo.png":50}.items():
    app_icon(size).save(TAURI / name)
for name in ("icon.ico", "icon.icns"):
    (TAURI / name).write_bytes((BUILD / name).read_bytes())
