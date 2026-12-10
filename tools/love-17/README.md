# 17 周年演示视频工具（正言，2026-12-10）

录"熊老婆视角"的手机演示视频，并配一段原创背景音乐。只在需要重录时用，不参与网站运行。

## 录屏

```bash
node tools/love-17/showreel.js /path/to/frames
```

用 iPhone 15 Pro 模拟、上海时区，打开线上首页 → 点"点亮十七年"→ 看完连线 → 点月洞窗进画廊 → 停在当天画信卡片。用 CDP `Page.startScreencast` 按 3 倍像素出帧（1179×1977），帧和 `list.txt`（每帧真实时长）写进目标目录。

脚本把线上地址写死，只有当天是 12-10 才会进入纪念日流程；别的日子要加时钟模拟。

拼成视频（去掉开头尺寸不对的帧后）：

```bash
ffmpeg -y -f concat -safe 0 -i list.txt -vf "fps=30,scale=1178:-2,format=yuv420p" -c:v libx264 -crf 18 out.mp4
```

## 配乐

```bash
python3 tools/love-17/compose.py 37.9 bgm.wav
```

numpy 合成的原创 D 大调钢琴琶音 + 铺底 + 铃音，关键时刻卡在 TAP 5.2s、ARRIVE 22.0s、GALLERY 29.5s、CARD 32.6s（改视频节奏时同步改脚本里这四个数）。混入视频：

```bash
ffmpeg -y -i out.mp4 -i bgm.wav -filter:a "volume=5dB,alimiter" -c:v copy -c:a aac -b:a 192k -shortest out-bgm.mp4
```
