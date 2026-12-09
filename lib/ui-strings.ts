// Words the site's own code writes for a visitor, by key. A client tool never
// hard-codes these: the page passes uiStringsFor(language) as props.
export type UiStrings = typeof zh;

const zh = {
  toolLabel: "BPM 与调性检测工具",
  dropzoneTitle: "把音频文件拖到这里，或点击选择文件",
  dropzoneHint: "mp3 / wav / flac，可一次多首 · 文件不上传，全程本地分析",
  chooseFile: "选择文件",
  primaryNotReady: "先放入音频文件",
  primaryReady: "开始测 BPM 和调性",
  primaryBusy: "分析中…",
  proLink: "专业版可一次整批 100–1000 个文件",
  progressDecode: "正在解码并检测节拍",
  progressFile: "第 {i} 首，共 {n} 首",
  confidence: "置信度",
  keyLabel: "调性",
  octave: "半速/倍速",
  octaveHalf: "半速（÷2）",
  octaveNormal: "原速（1×）",
  octaveDouble: "倍速（2×）",
  suggestLabel: "建议",
  lowConfidenceNote: "置信度低于 0.7，建议打拍手动核对",
  copy: "复制结果",
  copied: "已复制",
  exportCsv: "导出 CSV",
  again: "再测一批",
  clear: "清空",
  errorUndecodable: "无法解码，请换 mp3、wav 或 flac 再试",
  errorTitle: "有文件没能处理",
  elapsed: "本次分析用时 {s} · 文件未离开你的设备",
  bpmUnit: "BPM",
  tempoAdvice: "落在{band}区间",
  bandBallad: "慢歌",
  bandPop: "流行",
  bandDance: "舞曲",
  bandFast: "快节奏",
  bandVerySlow: "很慢",
};

/** Fill a {var} template (plain strings only, so a server page can pass the whole set to a client tool). */
export function tpl(t: string, vars: Record<string, string | number>): string {
  return t.replace(/\{(\w+)\}/g, (_m, k) => (k in vars ? String(vars[k]) : `{${k}}`));
}

export function uiStringsFor(_language: string): UiStrings {
  return zh;
}
