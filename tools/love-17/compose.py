# 原创配乐：D 大调，钢琴琶音 + 铺底 + 铃音，卡在视频的关键时刻
import numpy as np, wave, sys
SR = 44100
DUR = float(sys.argv[1]) if len(sys.argv) > 1 else 37.9
TAP, ARRIVE, GALLERY, CARD = 5.2, 22.0, 29.5, 32.6
N = int(SR * (DUR + 4))
L = np.zeros(N); R = np.zeros(N)

def hz(name):
    notes = {'C':0,'C#':1,'D':2,'D#':3,'E':4,'F':5,'F#':6,'G':7,'G#':8,'A':9,'A#':10,'B':11}
    n, o = name[:-1], int(name[-1])
    return 440.0 * 2 ** ((notes[n] + 12 * (o + 1) - 69) / 12)

def add(sig, t, pan=0.0, gain=1.0):
    i = int(t * SR); j = min(N, i + len(sig))
    if i >= N: return
    s = sig[: j - i] * gain
    L[i:j] += s * np.sqrt((1 - pan) / 2); R[i:j] += s * np.sqrt((1 + pan) / 2)

def piano(f, dur=2.6, vel=0.5):
    t = np.arange(int(SR * dur)) / SR
    out = np.zeros_like(t)
    for k in range(1, 7):
        out += (1 / k ** 1.6) * np.sin(2 * np.pi * f * k * (1 + 0.0004 * k * k) * t) * np.exp(-t * (1.6 + 0.9 * k))
    env = np.minimum(1, t / 0.006)
    return out * env * vel

def bell(f, dur=4.5, vel=0.35):
    t = np.arange(int(SR * dur)) / SR
    out = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * d) for r, a, d in [(1, 1, 0.9), (2.76, 0.45, 1.8), (5.4, 0.22, 3.2), (8.93, 0.1, 5)])
    return out * np.minimum(1, t / 0.003) * vel

def pad(freqs, dur, vel=0.12, attack=1.8, release=2.2):
    t = np.arange(int(SR * dur)) / SR
    out = np.zeros_like(t)
    for f in freqs:
        for det in (-0.12, 0.12):
            ff = f * 2 ** (det / 12)
            out += np.sin(2 * np.pi * ff * t + 0.3 * np.sin(2 * np.pi * 0.2 * t)) + 0.25 * np.sin(2 * np.pi * 2 * ff * t)
    env = np.minimum(1, t / attack) * np.minimum(1, (dur - t) / release).clip(0)
    return out / len(freqs) * env * vel

CH = {
    'Dmaj7': ['D3', 'A3', 'C#4', 'F#4', 'A4', 'E5'],
    'Bm7':   ['B2', 'F#3', 'A3', 'D4', 'F#4', 'C#5'],
    'Gmaj7': ['G2', 'D3', 'F#3', 'B3', 'D4', 'A4'],
    'Asus':  ['A2', 'E3', 'G3', 'D4', 'E4', 'B4'],
    'Dmaj9': ['D3', 'A3', 'E4', 'F#4', 'C#5', 'E5'],
}

# 1) 开头：铺底慢慢起来，几颗高音像星星在呼吸
add(pad([hz(n) for n in ['D3', 'A3', 'F#4', 'C#5']], TAP + 1.5, vel=0.10, attack=2.2, release=1.2), 0.0)
for t, n, p in [(1.4, 'A5', -0.4), (2.9, 'F#5', 0.4), (4.2, 'C#6', -0.2)]:
    add(bell(hz(n), vel=0.10), t, p)

# 2) 点按钮：一声铃
add(bell(hz('D6'), vel=0.26), TAP, 0.0)
add(bell(hz('A5'), vel=0.16), TAP + 0.05, -0.3)

# 3) 连线：钢琴琶音，四个和弦循环，越往后越密，跟着金线加速
prog = ['Dmaj7', 'Bm7', 'Gmaj7', 'Asus']
t = TAP + 0.9
bar = 0
while t < ARRIVE - 0.6:
    progress = (t - TAP) / (ARRIVE - TAP)
    step = 0.48 - 0.16 * progress          # 八分音符逐渐变密
    chord = CH[prog[bar % 4]]
    add(pad([hz(n) for n in chord[:3]], 8 * step + 1.5, vel=0.07, attack=0.6, release=1.2), t)
    for k, idx in enumerate([0, 1, 2, 3, 4, 3, 2, 5]):
        if t + k * step >= ARRIVE - 0.4: break
        add(piano(hz(chord[idx]), vel=0.30 + 0.12 * progress), t + k * step, pan=(idx - 2.5) / 6)
    t += 8 * step
    bar += 1

# 4) 连到今天：一个大和弦 + 一串向上的铃音
for k, n in enumerate(CH['Dmaj9']):
    add(piano(hz(n), dur=5.5, vel=0.42), ARRIVE + k * 0.035, pan=(k - 2.5) / 5)
add(pad([hz(n) for n in ['D3', 'A3', 'F#4', 'E5']], GALLERY - ARRIVE + 2.5, vel=0.12, attack=0.4, release=2.0), ARRIVE)
for k, n in enumerate(['D6', 'F#6', 'A6', 'C#7']):
    add(bell(hz(n), vel=0.15), ARRIVE + 0.25 + k * 0.16, pan=-0.5 + k * 0.33)
# 停留时几颗稀疏的音
for t0, n in [(24.6, 'A4'), (25.8, 'F#4'), (27.0, 'E4'), (28.2, 'D4')]:
    add(piano(hz(n), vel=0.22), t0, pan=0.2)

# 5) 进画廊：一声轻铃，G → D 收束
add(bell(hz('A5'), vel=0.18), GALLERY, 0.2)
for k, n in enumerate(CH['Gmaj7'][:5]):
    add(piano(hz(n), dur=3.5, vel=0.26), GALLERY + 0.1 + k * 0.12, pan=(k - 2) / 5)
for k, n in enumerate(['D3', 'A3', 'F#4', 'A4', 'D5']):
    add(piano(hz(n), dur=6.0, vel=0.28), CARD + k * 0.14, pan=(k - 2) / 5)
add(pad([hz(n) for n in ['D3', 'A3', 'F#4', 'C#5', 'E5']], DUR - GALLERY + 1, vel=0.12, attack=1.5, release=3.0), GALLERY)
add(bell(hz('F#6'), vel=0.10), CARD + 1.2, 0.4)
add(bell(hz('D6'), vel=0.08), CARD + 2.6, -0.4)

# 简单混响：指数衰减噪声做卷积
def reverb(x, secs=2.4, mix=0.28, seed=1):
    rng = np.random.default_rng(seed)
    n = int(SR * secs)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / SR * 3.2)
    ir /= np.sqrt(np.sum(ir ** 2))
    size = 1 << int(np.ceil(np.log2(len(x) + n)))
    wet = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[: len(x)]
    return x * (1 - mix) + wet * mix

L = reverb(L, seed=1); R = reverb(R, seed=2)
out = np.stack([L, R], axis=1)[: int(SR * DUR)]
# 开头 0.8 秒淡入、结尾 3 秒淡出
n = len(out); env = np.ones(n)
fi = int(0.8 * SR); fo = int(3.0 * SR)
env[:fi] = np.linspace(0, 1, fi); env[-fo:] = np.linspace(1, 0, fo) ** 1.5
out *= env[:, None]
out = np.tanh(out / np.max(np.abs(out)) * 1.1) * 0.7   # 轻微压一下峰值
pcm = (out * 32767).astype('<i2')
with wave.open(sys.argv[2] if len(sys.argv) > 2 else 'bgm.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('ok', n / SR)
