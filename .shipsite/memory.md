# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-09 · BPM Finder 的签名元素是「节拍标尺/拍尺」：logo 四根刻度条（第三根琥珀最高）、工具卡缘刻度、结果卡逐拍点亮与进度，一套 motif 贯穿。品牌色深松绿 #14211d 地 + #1d2f2a 面板 + 琥珀 #ffb454 电平灯，标题用 Big Shoulders Display，正文 Noto Sans SC。 — why: 暗场 LED 调音台方向在 1440 渲染中成立且与竞品（白/绿页）和近期站点（黄地）拉开；后续页面必须沿用同一 token，不得引入新主色。 (from run_f72909bb-d6f-design)

## Open issues
_(none yet)_

## Lessons
- 2026-12-09 · 工具首屏多时刻（ready/working/done/error）必须互斥显示：草稿里只写 display:block 规则、漏写隐藏规则，会让导出/复制按钮在输入前就出现，被判 tool-states:empty-state 阻断。 — why: BPM Finder 首屏 1440 渲染实测：CSS 只写各时刻的显示规则，非当前时刻内容全部叠出，触发两条阻断。visual_recipe 的 .tool .state-* 互斥写法是正确模板。 (from run_f72909bb-d6f-design)
