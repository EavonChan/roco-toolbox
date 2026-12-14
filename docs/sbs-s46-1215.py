from PIL import Image, ImageDraw
import os

base = r"D:\Code\roco-toolbox-clone\docs\pr\my-pets-metric-1215"

def side_by_side(name, before, after, label_b, label_a, pad=12, scale=1.0):
    pb, pa = os.path.join(base, before), os.path.join(base, after)
    ib, ia = Image.open(pb).convert("RGB"), Image.open(pa).convert("RGB")
    if scale != 1.0:
        ib = ib.resize((int(ib.width * scale), int(ib.height * scale)), Image.LANCZOS)
        ia = ia.resize((int(ia.width * scale), int(ia.height * scale)), Image.LANCZOS)
    head = 34
    w = ib.width + ia.width + pad * 3
    h = max(ib.height, ia.height) + head + pad * 2
    canvas = Image.new("RGB", (w, h), (246, 247, 249))
    d = ImageDraw.Draw(canvas)
    d.text((pad, 10), label_b, fill=(185, 28, 28))
    d.text((pad * 2 + ib.width, 10), label_a, fill=(5, 122, 85))
    canvas.paste(ib, (pad, head))
    canvas.paste(ia, (pad * 2 + ib.width, head))
    d.line([(pad * 2 + ib.width - pad // 2, 0), (pad * 2 + ib.width - pad // 2, h)], fill=(200, 200, 200), width=2)
    out = os.path.join(base, name)
    canvas.save(out)
    print(f"{name}: {canvas.width}x{canvas.height}")

side_by_side("compare-887-landscape.png", "before-887-landscape.png", "after-887-landscape.png",
             "BEFORE 887x361 编号/蛋组 · 卡头 No.030", "AFTER 887x361 身高/体重 · 卡头 高100%", scale=0.62)
side_by_side("compare-1180-wide.png", "before-1180-wide.png", "after-1180-wide.png",
             "BEFORE 1180x820 宽横屏（未受影响）", "AFTER 1180x820 宽横屏（未受影响）", scale=0.62)
side_by_side("compare-390-portrait.png", "before-390-portrait.png", "after-390-portrait.png",
             "BEFORE 390x844 竖屏（未受影响）", "AFTER 390x844 竖屏（未受影响）", scale=0.55)
