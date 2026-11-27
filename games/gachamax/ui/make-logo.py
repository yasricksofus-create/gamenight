# Gacha MAX logo: hand-made chunky pixel letters + the PixelLab crossed-swords icon.
import os
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
import numpy as np
L = {
"G": [".####.","##..##","##....","##....","##.###","##..##","##..##",".####."],
"A": [".####.","##..##","##..##","######","##..##","##..##","##..##","##..##"],
"C": [".####.","##..##","##....","##....","##....","##....","##..##",".####."],
"H": ["##..##","##..##","##..##","######","##..##","##..##","##..##","##..##"],
"M": ["##...##","###.###","#######","##.#.##","##...##","##...##","##...##","##...##"],
"X": ["##..##","##..##",".####.","..##..","..##..",".####.","##..##","##..##"],
}
def word(w, s, gap):
    cols = []
    for i, ch in enumerate(w):
        g = np.array([[c == "#" for c in r] for r in L[ch]], bool)
        g = g.repeat(s, 0).repeat(s, 1)
        cols.append(g)
        if i < len(w) - 1: cols.append(np.zeros((8 * s, gap), bool))
    return np.hstack(cols)
def paint(mask, ramp):
    # vertical colour ramp (light at the top), 1 px lighter top edge on each stroke
    h, w = mask.shape
    out = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        c = ramp[min(len(ramp) - 1, y * len(ramp) // h)]
        out[y, mask[y]] = (*c, 255)
    top = mask & ~np.vstack([np.zeros((1, w), bool), mask[:-1]])
    out[top] = (*ramp[0], 255)
    return out
def outline(img, color, n=1, diag=True):
    a = img[:, :, 3] > 0
    h, w = a.shape
    pad = np.zeros((h + 2 * n, w + 2 * n, 4), np.uint8)
    pad[n:n + h, n:n + w] = img
    m = np.zeros((h + 2 * n, w + 2 * n), bool)
    for dy in range(-n, n + 1):
        for dx in range(-n, n + 1):
            if not diag and abs(dy) + abs(dx) > n: continue
            m[n + dy:n + dy + h, n + dx:n + dx + w] |= a
    edge = m & (pad[:, :, 3] == 0)
    pad[edge] = (*color, 255)
    if color == RIM:
        # a rim pixel stuck in a notch between letters (no empty pixel beside it) becomes ink
        a2 = pad[:, :, 3] > 0
        empty = np.pad(~a2, 1, constant_values=True)
        touch = empty[:-2, 1:-1] | empty[2:, 1:-1] | empty[1:-1, :-2] | empty[1:-1, 2:]
        pad[edge & ~touch] = (*INK, 255)
    return pad
GOLD = [(255, 247, 196), (255, 226, 120), (240, 186, 74), (214, 140, 44), (168, 98, 30)]
LAV = [(232, 236, 255), (190, 198, 255), (150, 160, 240), (118, 126, 214)]
INK, RIM = (11, 9, 20), (58, 40, 110)
gacha = outline(outline(paint(word("GACHA", 2, 2), LAV), INK), RIM, diag=False)
mx = outline(outline(paint(word("MAX", 3, 3), GOLD), INK), RIM, diag=False)
# drop shadow 1 px under MAX
def shadow(img):
    h, w, _ = img.shape
    out = np.zeros((h + 2, w, 4), np.uint8)
    sh = img[:, :, 3] > 0
    out[2:h + 2][sh] = (*INK, 255)
    out[:h][sh] = img[sh]
    return out
mx = shadow(mx)
swords = Image.open(os.path.join(HERE, "icon-donjon.png")).convert("RGBA")
orb = Image.open(os.path.join(HERE, "icon-orbe.png")).convert("RGBA")
W = 44 + max(gacha.shape[1], mx.shape[1]) + 2
H = max(48, gacha.shape[0] + mx.shape[0])
logo = Image.new("RGBA", (W, H))
emb = Image.new("RGBA", (44, 48))
emb.alpha_composite(orb, ((44 - orb.width) // 2, (48 - orb.height) // 2))
emb.alpha_composite(swords, ((44 - swords.width) // 2, (48 - swords.height) // 2))
logo.alpha_composite(emb, (0, (H - 48) // 2))
tx = 44
logo.alpha_composite(Image.fromarray(gacha), (tx + (max(gacha.shape[1], mx.shape[1]) - gacha.shape[1]) // 2, 0))
logo.alpha_composite(Image.fromarray(mx), (tx + (max(gacha.shape[1], mx.shape[1]) - mx.shape[1]) // 2, gacha.shape[0]))
logo = logo.crop(logo.getbbox())
logo.save(os.path.join(HERE, "gachamax-logo.png"))
emb.crop(emb.getbbox()).save(os.path.join(HERE, "gachamax-icon.png"))
print(logo.size, emb.crop(emb.getbbox()).size)
