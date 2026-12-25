# Needle sprays for the pines: four branch tips built from separate bottle-brush shoots with daylight between them.
# usage: python3 bake_spray.py <assets/tex dir>
import sys, math, random
import numpy as np
from PIL import Image, ImageDraw
W, H, SS = 1024, 512, 3
def tile(seed):
    R = random.Random(seed); w, h = W * SS, H * SS
    A = Image.new('L', (w, h), 0); C = Image.new('RGB', (w, h), (0, 0, 0)); a = ImageDraw.Draw(A); c = ImageDraw.Draw(C)
    def line(p, col, wd):
        c.line(p, fill=tuple(int(max(0, min(255, v))) for v in col), width=max(1, round(wd * SS)), joint='curve'); a.line(p, fill=255, width=max(1, round(wd * SS)), joint='curve')
    def curve(x, y, ang, ln, bend, n=14):
        P = [(x, y)]; 
        for i in range(n): ang += bend / n; x += math.cos(ang) * ln / n; y += math.sin(ang) * ln / n; P.append((x, y))
        return P
    shoots = []
    m = curve(4 * SS, h * .5, R.uniform(-.06, .06), w * .80, R.uniform(-.22, .22), 40); wood = [(m, 5.2)]
    shoots.append((m[-9:] + curve(*m[-1], math.atan2(m[-1][1] - m[-2][1], m[-1][0] - m[-2][0]), w * .09, R.uniform(-.2, .2), 8)[1:], 1.05))
    side = R.choice([-1, 1]); f = .10
    while f < .97:
        i = min(39, int(f * 40)); x, y = m[i]; g = math.atan2(m[i + 1][1] - y, m[i + 1][0] - x); ln = h * (.60 * (1 - abs(f - .42) * .95)) * R.uniform(.8, 1.12); t = curve(x, y, g + side * R.uniform(.62, .92), ln, -side * R.uniform(.15, .5), 18); wood.append((t, 2.6))
        shoots.append((t[4:], 1.0))
        for q in (5, 9, 13):
            if ln < h * .2 and q == 6: continue
            for s2 in (-1, 1):
                if R.random() < .22: continue
                gx, gy = t[q]; ga = math.atan2(t[q + 1][1] - gy, t[q + 1][0] - gx); u = curve(gx, gy, ga + s2 * R.uniform(.5, .85), ln * R.uniform(.30, .44), -s2 * .25, 10); wood.append((u, 1.8)); shoots.append((u[3:], .80))
        side = -side; f += R.uniform(.058, .088)
    for P, wd in wood: line(P, (74, 54, 36), wd)
    R.shuffle(shoots); needles = []
    for P, sc in shoots:
        L = sum(math.dist(P[i], P[i + 1]) for i in range(len(P) - 1)); n = int(L / SS * .72); tone = R.uniform(.86, 1.16); layer = R.random()
        for k in range(n):
            f = (k + R.random()) / n; q = min(len(P) - 2, int(f * (len(P) - 1))); r = f * (len(P) - 1) - q; x = P[q][0] + (P[q + 1][0] - P[q][0]) * r; y = P[q][1] + (P[q + 1][1] - P[q][1]) * r; g = math.atan2(P[q + 1][1] - P[q][1], P[q + 1][0] - P[q][0])
            for s in (-1, 1):
                sp = R.uniform(.25, 1.0) * (1 - .55 * f ** 3); nl = 50 * SS * sc * R.uniform(.72, 1.08) * (.72 + .28 * math.sin(math.pi * min(1, f + .25))); depth = R.random(); N = curve(x, y, g + s * sp, nl, -s * R.uniform(.05, .35), 5); needles.append((layer * .6 + depth * .4, N, tone, f))
    needles.sort(key=lambda z: z[0])
    for d, N, tone, f in needles:
        lit = (.50 + .62 * d) * tone; root = (60 * lit, 70 * lit, 42 * lit); tip = ((100 + 26 * f) * lit, (113 + 16 * f) * lit, 66 * lit); line(N[:3], root, 1.75); line(N[2:5], [(p + q) / 2 for p, q in zip(root, tip)], 1.7); line(N[4:], tip, 1.3)
    al = np.asarray(A.resize((W, H), Image.BOX), float) / 255; co = np.asarray(C, float) ** 2 * (np.asarray(A)[..., None] > 0); co = co.reshape(H, SS, W, SS, 3).sum((1, 3)); ct = (np.asarray(A) > 0).reshape(H, SS, W, SS).sum((1, 3))
    # keep the sheet edge empty so no quad ever shows its outline
    ex = np.minimum(np.arange(W)[::-1], 1e9) / 18; ey = np.minimum(np.arange(H), np.arange(H)[::-1]) / 14; al *= np.clip(ex, 0, 1)[None] * np.clip(ey, 0, 1)[:, None]
    # bleed colour outwards (pull-push)
    lv = [(co, ct.astype(float))]
    while min(lv[-1][1].shape) > 1: p, q = lv[-1]; s = q.shape; lv.append((p.reshape(s[0] // 2, 2, s[1] // 2, 2, 3).sum((1, 3)), q.reshape(s[0] // 2, 2, s[1] // 2, 2).sum((1, 3))))
    cur = lv[-1][0] / np.maximum(lv[-1][1], 1e-6)[..., None]
    for p, q in lv[-2::-1]: up = cur.repeat(2, 0).repeat(2, 1); k = np.clip(q / (SS * SS * .5), 0, 1)[..., None]; cur = up * (1 - k) + p / np.maximum(q, 1e-6)[..., None] * k
    print('coverage %.2f' % (al > .32).mean()); return np.sqrt(cur), al
T = [tile(s) for s in (5, 12, 23, 31)]
join = lambda k: np.concatenate([np.concatenate([T[0][k], T[1][k]], 1), np.concatenate([T[2][k], T[3][k]], 1)], 0)
Image.fromarray(join(0).clip(0, 255).astype('u1')).save(sys.argv[1] + '/spray_c.webp', quality=88); Image.fromarray((join(1) * 255).astype('u1')).save(sys.argv[1] + '/spray_a.webp', lossless=True)
