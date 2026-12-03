import sys, numpy as np, cv2
src, out = sys.argv[1], sys.argv[2]
L = int(sys.argv[3]) if len(sys.argv)>3 else 246
R = int(sys.argv[4]) if len(sys.argv)>4 else 392
im = cv2.imread(src)  # 640x512 BGR
h, w = im.shape[:2]
a = im[:, :L]; b = im[:, R:]
# soft blend seam over 8px
bw = 8
st = np.concatenate([a[:, :-bw], np.zeros((h, bw, 3), np.uint8), b[:, bw:]], axis=1).astype(np.float32)
for i in range(bw):
    t = (i + 0.5) / bw
    st[:, L - bw + i] = a[:, L - bw + i] * (1 - t) + b[:, i] * t
st = st.astype(np.uint8)
W = st.shape[1]
# mask the gift patches/ribbon near seam (bottom only, avoid tube bodies)
hsv = cv2.cvtColor(st, cv2.COLOR_BGR2HSV)
mask = np.zeros((h, W), np.uint8)
gx0, gx1, gy0 = L - 20, L + 26, 445
reg = hsv[gy0:, gx0:gx1]
Hh, S, V = reg[..., 0].astype(int), reg[..., 1].astype(int), reg[..., 2].astype(int)
green = (Hh > 25) & (Hh < 95) & (S > 40)
red = ((Hh < 8) | (Hh > 165)) & (S > 120)
brown = (Hh >= 5) & (Hh <= 25) & (S > 60) & (V < 200)
mask[gy0:, gx0:gx1] = (green | red | brown).astype(np.uint8) * 255
mask[428:, L - 9:L + 14] = 255
mask = cv2.dilate(mask, np.ones((3, 3), np.uint8), 1)
st = cv2.inpaint(st, mask, 9, cv2.INPAINT_TELEA)
cv2.imwrite(out.replace('.jpg', '-mask.png'), mask)
# widen to original width with mirrored, blurred margins
pad = w - W; pl = pad // 2; pr = pad - pl
left = cv2.flip(st[:, :pl], 1); right = cv2.flip(st[:, -pr:], 1)
canvas = np.concatenate([left, st, right], axis=1)
blur = cv2.GaussianBlur(canvas, (0, 0), 6)
alpha = np.ones((h, w), np.float32)
ramp = 30
for x in range(w):
    if x < pl: a_ = 0.0 if x < pl - ramp else (x - (pl - ramp)) / ramp
    elif x >= pl + W: a_ = 0.0 if x >= pl + W + ramp else 1 - (x - (pl + W)) / ramp
    else: a_ = 1.0
    alpha[:, x] = a_
alpha = alpha[..., None]
res = (canvas * alpha + blur * (1 - alpha)).astype(np.uint8)
cv2.imwrite(out, res, [cv2.IMWRITE_JPEG_QUALITY, 92])
print(W, pl, pr)
