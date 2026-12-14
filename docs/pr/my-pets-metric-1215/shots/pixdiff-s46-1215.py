from PIL import Image, ImageChops
import os

base = r"D:\Code\roco-toolbox-clone\docs\pr\my-pets-metric-1215"
pairs = [
    ("before-887-landscape.png", "after-887-landscape.png"),
    ("before-1180-wide.png", "after-1180-wide.png"),
    ("before-390-portrait.png", "after-390-portrait.png"),
]
for a, b in pairs:
    ia = Image.open(os.path.join(base, a)).convert("RGB")
    ib = Image.open(os.path.join(base, b)).convert("RGB")
    if ia.size != ib.size:
        print(f"{a}: size differ {ia.size} vs {ib.size}")
        continue
    diff = ImageChops.difference(ia, ib)
    bbox = diff.getbbox()
    mask = diff.convert("L").point(lambda v: 255 if v >= 8 else 0)
    hist = mask.histogram()
    changed = sum(hist[1:])
    total = ia.size[0] * ia.size[1]
    print(f"{a}: diffPixels={changed}/{total} ({changed / total * 100:.2f}%) bbox={bbox}")
