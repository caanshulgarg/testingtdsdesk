"""python3 make-icons.py - the app's icon and splash sources (next-mobile), drawn from FinCom's "F" mark (console/public/
favicon.svg's F, on indigo #4F46E5). Writes assets/*.png; then `npm run mobile:assets` makes every size iOS and Android need."""
import os
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "assets")
INDIGO, WHITE = (79, 70, 229, 255), (255, 255, 255, 255)
F = [(10, 9), (22, 9), (22, 12), (13.5, 12), (13.5, 15.5), (21, 15.5), (21, 18.5), (13.5, 18.5), (13.5, 23), (10, 23)]   # on a 32 grid, centred on 16,16

def draw(size, bg, f_height):
    # f_height: the F's height as a share of the image (the mark is 14 of 32 units tall)
    im = Image.new("RGBA", (size, size), bg); d = ImageDraw.Draw(im)
    k = size * f_height / 14
    d.polygon([(size / 2 + (x - 16) * k, size / 2 + (y - 16) * k) for x, y in F], fill=WHITE)
    return im

os.makedirs(OUT, exist_ok=True)
draw(1024, INDIGO, 0.44).convert("RGB").save(os.path.join(OUT, "icon-only.png"))           # iOS: no transparency
draw(1024, (0, 0, 0, 0), 0.30).save(os.path.join(OUT, "icon-foreground.png"))              # Android adaptive: inside the safe zone
Image.new("RGB", (1024, 1024), INDIGO[:3]).save(os.path.join(OUT, "icon-background.png"))
for n in ["splash.png", "splash-dark.png"]: draw(2732, INDIGO, 0.12).convert("RGB").save(os.path.join(OUT, n))
for f in sorted(os.listdir(OUT)):
    im = Image.open(os.path.join(OUT, f)); assert im.size[0] == im.size[1] and im.size[0] in (1024, 2732), f
    print(f, im.size, im.mode)
