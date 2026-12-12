# 日更缩略图

[love-minnie-daily-upload](/Users/surfin/.agent/skills/love-minnie-daily-upload/SKILL.md) 会为当天的原图生成 `images/thumbs/YYYYMMDD.webp`，一并提交并核验。排期发布、回填和替换也走这个入口。

如果回执出现 `thumb: not-generated`，先确认原图和目录的线上结果。缩略图缺失时，画历、长廊、胶卷和纪念页会改用原图，加载会多耗一些流量。

排除故障后原样重跑上画命令。原图和文案已提交时，脚本只补缺少的缩略图。不要重新制作整批图片，也不要整目录提交。
