"use client";

import { track } from "@/lib/shipsite-events";
import { tempoFromPeriod } from "@/lib/tempo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { tpl } from "@/lib/ui-strings";
import type { UiStrings } from "@/lib/ui-strings";

/* ------------------------------------------------------------------ */
/* Signal analysis: decode → mono downmix → onset envelope → autocorrelation
   tempo estimate with half/double disambiguation → chroma key detection.   */

const SAMPLE_RATE = 22050;
const HOP = 512;
const WIN = 1024;

type Analysis = {
  bpm: number;
  confidence: number;
  octave: "half" | "normal" | "double";
  key: string;
  camelot: string;
  band: string;
  seconds: number;
};

function downmix(buffer: AudioBuffer): Float32Array {
  const ch = buffer.numberOfChannels;
  const out = new Float32Array(buffer.length);
  for (let c = 0; c < ch; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += data[i] / ch;
  }
  return out;
}

function resample(samples: Float32Array, from: number): Float32Array {
  if (from === SAMPLE_RATE) return samples;
  const ratio = from / SAMPLE_RATE;
  const out = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const p = i * ratio;
    const i0 = Math.floor(p);
    const frac = p - i0;
    const a = samples[i0] ?? 0;
    const b = samples[i0 + 1] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

/** Onset-strength envelope: per-hop positive flux of frame energy. A plain
    energy difference keeps the sharp attack of each beat; the earlier
    pair-summed detector aliased carrier ripple into the envelope and bent the
    tempo estimate by whole BPM. */
function onsetEnvelope(samples: Float32Array): Float32Array {
  const frames = Math.max(1, Math.floor((samples.length - WIN) / HOP));
  const energies = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const off = f * HOP;
    let e = 0;
    for (let i = 0; i < WIN; i++) {
      const x = samples[off + i] || 0;
      e += x * x;
    }
    energies[f] = e;
  }
  const env = new Float32Array(frames);
  for (let f = 1; f < frames; f++) env[f] = Math.max(0, energies[f] - energies[f - 1]);
  // normalize
  let max = 0;
  for (let i = 0; i < frames; i++) max = Math.max(max, env[i]);
  if (max > 0) for (let i = 0; i < frames; i++) env[i] /= max;
  return env;
}

function autocorrelationTempo(env: Float32Array): { bpm: number; confidence: number } {
  const fps = SAMPLE_RATE / HOP;
  const minLag = Math.round((60 / 220) * fps); // 220 BPM cap
  const maxLag = Math.round((60 / 50) * fps); // 50 BPM floor
  const n = env.length;
  let best = { lag: 0, score: -1 };
  const scores: { lag: number; score: number }[] = [];
  for (let lag = minLag; lag <= Math.min(maxLag, n - 1); lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += env[i] * env[i + lag];
    s /= n - lag;
    scores.push({ lag, score: s });
    if (s > best.score) best = { lag, score: s };
  }
  if (!best.lag) return { bpm: 0, confidence: 0 };
  // Measure the period across several beats. The ACF peak falls between
  // integer frames, so refine it with parabolic interpolation first: at this
  // frame rate one frame of period error is about 0.35 BPM at 120, which
  // integer lags alone cannot resolve. Each beat multiple's peak is refined
  // the same way before it is averaged in, weighted by beats².
  let T = parabolicLag(scores, best.lag);
  let weight = 1;
  for (let beats = 2; beats <= 12; beats++) {
    const center = T * beats;
    if (center + beats >= n / 2) break;
    let strongest = 0, interval = 0;
    const lo = Math.max(minLag, Math.round(center - beats));
    const hi = Math.min(maxLag, Math.round(center + beats));
    for (let k = lo; k <= hi; k++) {
      let sum = 0;
      for (let i = k; i < n; i++) sum += env[i] * env[i-k];
      sum /= n-k;
      if (sum > strongest) { strongest = sum; interval = k; }
    }
    if (strongest >= best.score * 0.5 && interval) {
      T = (T * weight + (parabolicLag(scores, interval) / beats) * beats * beats) / (weight + beats * beats);
      weight += beats * beats;
    }
  }
  // mean of scores around the peak, excluding the peak neighbourhood
  let sum = 0;
  let count = 0;
  for (const { lag, score } of scores) {
    if (Math.abs(lag - best.lag) > best.lag * 0.1) {
      sum += score;
      count++;
    }
  }
  const mean = count ? sum / count : 0;
  const peak = best.score;
  const confidence = Math.max(0, Math.min(1, (peak - mean) / (peak + 1e-9)));
  return { bpm: tempoFromPeriod(T, fps), confidence };
}

/** Parabolic interpolation over the ACF around lag k: the correlation peak
    falls between integer frames, so this gives the period to a fraction of a
    frame. Falls back to k when the vertex is outside [k-0.5, k+0.5] or the
    neighbours are outside the searched range. */
function parabolicLag(scores: { lag: number; score: number }[], k: number): number {
  const at = (l: number) => scores.find((s) => s.lag === l)?.score;
  const y0 = at(k - 1), y1 = at(k), y2 = at(k + 1);
  if (y0 === undefined || y1 === undefined || y2 === undefined) return k;
  const denom = y0 - 2 * y1 + y2;
  if (!denom) return k;
  let delta = (0.5 * (y0 - y2)) / denom;
  if (Math.abs(delta) > 0.5) delta = 0;
  return k + delta;
}

/** Pick the most plausible BPM in 70–180 by folding octaves. */
function disambiguate(bpm: number): { bpm: number; octave: "half" | "normal" | "double" } {
  let v = bpm;
  let octave: "half" | "normal" | "double" = "normal";
  while (v < 70) {
    v *= 2;
    octave = "half";
  }
  while (v > 180) {
    v /= 2;
    octave = "double";
  }
  return { bpm: v, octave };
}

const KEYS = [
  ["C", "A"], ["D♭", "F"], ["D", "G"], ["E♭", "B♭"], ["E", "C"], ["F", "D"],
  ["G", "B♭"], ["A♭", "F"], ["A", "C"], ["B♭", "G"], ["B", "A♭"], ["C", "E"],
];

const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** Chroma via a coarse constant-Q-ish DFT over pitch classes. */
function chroma(samples: Float32Array): number[] {
  const ch = new Array(12).fill(0);
  const frames = 96;
  const N = 4096;
  const step = Math.max(N, Math.floor((samples.length - N) / frames));
  for (let f = 0; f < frames; f++) {
    const off = f * step;
    if (off + N > samples.length) break;
    for (let p = 0; p < 12; p++) {
      const midi = 48 + p; // C3..B3
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      // sample the fundamental and second harmonic with local oscillators
      let re = 0;
      let im = 0;
      for (let h = 1; h <= 2; h++) {
        const w = 2 * Math.PI * freq * h / SAMPLE_RATE;
        for (let i = 0; i < N; i += 4) {
          const x = samples[off + i];
          re += x * Math.cos(w * i) * (h === 1 ? 1 : 0.5);
          im += x * Math.sin(w * i) * (h === 1 ? 1 : 0.5);
        }
      }
      ch[p] += Math.sqrt(re * re + im * im);
    }
  }
  let sum = 0;
  for (const v of ch) sum += v;
  return sum > 0 ? ch.map((v) => v / sum) : ch;
}

function detectKey(c: number[]): { key: string; camelot: string } {
  let bestScore = -Infinity;
  let bestTonic = 0;
  let bestMinor = false;
  for (let t = 0; t < 12; t++) {
    for (const minor of [false, true]) {
      const prof = minor ? MINOR_PROFILE : MAJOR_PROFILE;
      let s = 0;
      for (let i = 0; i < 12; i++) s += c[(t + i) % 12] * prof[i];
      if (s > bestScore) {
        bestScore = s;
        bestTonic = t;
        bestMinor = minor;
      }
    }
  }
  const names = ["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  const keyName = bestMinor ? `${names[bestTonic]}m` : names[bestTonic];
  // Camelot: A = minor, B = major; 8B = C major, 8A = A minor.
  // The number advances one step per perfect fifth, so from the reference 8 (C major
  // / A minor) it is ((tonic * 7) + 7) mod 12 + 1, read on the key's own tonic.
  const tonicPc = bestMinor ? (bestTonic + 3) % 12 : bestTonic;
  const camelotNumber = ((tonicPc * 7 + 7) % 12) + 1;
  const camelot = `${camelotNumber}${bestMinor ? "A" : "B"}`;
  return { key: keyName, camelot };
}

function bandName(bpm: number, s: UiStrings): string {
  if (bpm < 70) return s.bandVerySlow;
  if (bpm < 100) return s.bandBallad;
  if (bpm < 135) return s.bandPop;
  if (bpm <= 180) return s.bandDance;
  return s.bandFast;
}

/** decodeAudioData has no timeout of its own; malformed input can hang it and
    leave the page in a frozen "working" state (P26). Race it against a timer. */
function decodeBuffer(ctx: AudioContext, bytes: ArrayBuffer, ms = 8000): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("decode-timeout")), ms);
    ctx
      .decodeAudioData(bytes)
      .then((b) => { clearTimeout(timer); resolve(b); })
      .catch((e) => { clearTimeout(timer); reject(e); });
  });
}

async function analyzeFile(file: File, s: UiStrings): Promise<Analysis> {
  const bytes = await file.arrayBuffer();
  const Ctx: typeof AudioContext =
    (window as unknown as { AudioContext: typeof AudioContext }).AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  let decoded: AudioBuffer;
  try {
    decoded = await decodeBuffer(ctx, bytes.slice(0));
  } catch {
    await ctx.close();
    throw new Error(s.errorUndecodable);
  }
  await ctx.close();
  const seconds = decoded.duration;
  const mono = resample(downmix(decoded), decoded.sampleRate);
  // cap the analysis window at ~6 minutes to keep phones responsive
  const cap = SAMPLE_RATE * 360;
  const view = mono.length > cap ? mono.subarray(0, cap) : mono;
  const env = onsetEnvelope(view);
  const { bpm: raw, confidence } = autocorrelationTempo(env);
  if (!raw) throw new Error(s.errorUndecodable);
  const estimate = disambiguate(raw);
  const octave = estimate.octave;
  // When a single onset frame over the entire observation would move the
  // estimate by more than a tenth of a BPM, report whole BPM, not tenths.
  const bpm = estimate.bpm / env.length > 0.1 ? Math.round(estimate.bpm) : estimate.bpm;
  const c = chroma(view);
  const { key, camelot } = detectKey(c);
  return { bpm, confidence: Math.max(0.05, Math.min(0.99, confidence)), octave, key, camelot, band: bandName(bpm, s), seconds };
}

/* ------------------------------------------------------------------ */

type Result = {
  id: string;
  name: string;
  ok: boolean;
  analysis?: Analysis;
  error?: string;
  octavePill: 1 | 2 | 0.5;
  confidence: number;
};

export default function BpmKeyDetector({ strings: s }: { strings: UiStrings }) {
  const [files, setFiles] = useState<File[]>([]);
  const [state, setState] = useState<"ready" | "working" | "success" | "error">("ready");
  const [results, setResults] = useState<Result[]>([]);
  const [stage, setStage] = useState("");
  const [progress, setProgress] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const startRef = useRef(0);

  // Consume the attempt only after React commits its first successful card.
  const pendingResult = useRef<string | null>(null);
  useEffect(() => {
    const attempt_id = pendingResult.current;
    if (!attempt_id || !results.some(r => r.ok && r.analysis)) return;
    pendingResult.current = null;
    track("task_complete", {attempt_id, tool: "bpm-key-detector", funnel_step: "result"});
  }, [results]);

  const pick = useCallback((list: FileList | null) => {
    if (list && list.length) setFiles(Array.from(list));
  }, []);

  const setPill = (id: string, pill: 1 | 2 | 0.5) => {
    setResults((rs) =>
      rs.map((r) => (r.id === id ? { ...r, octavePill: pill } : r)),
    );
  };

  const run = useCallback(async () => {
    if (!files.length || state === "working") return;
    const attempt_id = crypto.randomUUID();
    pendingResult.current = attempt_id;
    track("task_start", {attempt_id, tool: "bpm-key-detector", funnel_step: "tool_start"});
    setState("working");
    setProgress(0);
    setResults([]);
    setElapsed(null);
    startRef.current = Date.now();
    const out: Result[] = [];
    for (let i = 0; i < files.length; i++) {
      setStage(tpl(s.progressFile, { i: i + 1, n: files.length }));
      const f = files[i];
      const id = `${f.name}-${i}`;
      try {
        const a = await analyzeFile(f, s);
        out.push({ id, name: f.name, ok: true, analysis: a, octavePill: 1, confidence: a.confidence });
      } catch (e) {
        out.push({ id, name: f.name, ok: false, error: e instanceof Error ? e.message : s.errorUndecodable, octavePill: 1, confidence: 0 });
      }
      setResults([...out]);
      setProgress(Math.round(((i + 1) / files.length) * 100));
    }
    const secs = ((Date.now() - startRef.current) / 1000).toFixed(1);
    setElapsed(tpl(s.elapsed, { s: secs }));
    setStage("");
    const completed = out.filter(r => r.ok).length;
    if (!completed) pendingResult.current = null;
    setState(completed ? "success" : "error");
  }, [files, state, s]);

  const copyOne = async (r: Result) => {
    if (!r.analysis) return;
    const a = r.analysis;
    const text = `${r.name}: ${a.bpm.toFixed(1)} BPM · ${a.octave === "half" ? s.octaveHalf : a.octave === "double" ? s.octaveDouble : s.octaveNormal} · ${s.keyLabel} ${a.key} (${a.camelot}) · ${s.confidence} ${a.confidence.toFixed(2)}`;
    try {
      await navigator.clipboard.writeText(text);
      track("export", {format: "clipboard"});
      setCopiedId(r.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      /* clipboard refused: leave state alone */
    }
  };

  const exportCsv = () => {
    const rows = [["file", "bpm", "octave", "confidence", "key", "camelot", "seconds"]];
    for (const r of results) {
      if (!r.analysis) continue;
      const a = r.analysis;
      rows.push([
        r.name,
        a.bpm.toFixed(1),
        a.octave === "half" ? "half" : a.octave === "double" ? "double" : "normal",
        a.confidence.toFixed(2),
        a.key,
        a.camelot,
        a.seconds.toFixed(1),
      ]);
    }
    const csv = rows.map((r) => r.map((c) => `"${c.replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "bpm-key-results.csv";
    a.click();
    track("export", {format: "csv"});
    URL.revokeObjectURL(url);
  };

  const reset = () => {
    pendingResult.current = null;
    setFiles([]);
    setResults([]);
    setProgress(0);
    setStage("");
    setElapsed(null);
    setState("ready");
    if (inputRef.current) inputRef.current.value = "";
  };

  const primaryLabel =
    state === "working" ? s.primaryBusy : files.length ? s.primaryReady : s.primaryNotReady;

  const shownBpm = (r: Result) => {
    if (!r.analysis) return "—";
    const base = r.analysis.bpm;
    return (base * r.octavePill).toFixed(1);
  };

  const grouped = useMemo(
    () => ({
      ready: state === "ready",
      working: state === "working",
      done: state === "success",
      error: state === "error",
    }),
    [state],
  );

  return (
    <div className="bkd ss-tool" data-state={state === "ready" ? "idle" : state} id="tool" data-capability="bpm-key-detector" data-operation="tool-spec">
      <div
        className={`dropzone${dragOver ? " is-over" : ""}`}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          pick(e.dataTransfer.files);
        }}
      >
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3v12m0 0l-4-4m4 4l4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <div>
          <strong>{s.dropzoneTitle}</strong>
          <p className="quiet">{s.dropzoneHint}</p>
        </div>
        <button type="button" className="btn btn-quiet" onClick={(e) => { e.stopPropagation(); inputRef.current?.click(); }}>
          {s.chooseFile}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.flac,.m4a,.ogg"
          multiple
          data-tool-input="audio-files"
          onChange={(e) => pick(e.target.files)}
          aria-label={s.chooseFile}
        />
      </div>
      {files.length > 0 && (
        <ul className="filelist" aria-label={s.chooseFile}>
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              {results.find((r) => r.id === `${f.name}-${i}`) && results.find((r) => r.id === `${f.name}-${i}`)!.ok ? "✓" : "•"} {f.name}
            </li>
          ))}
        </ul>
      )}
      <div className="bkd-actions ss-action">
        <button
          type="button"
          className="btn btn-primary bkd-primary ss-primary"
          aria-disabled={files.length === 0 || state === "working"}
          data-primary-action
          data-jtbd-action
          onClick={() => {
            if (files.length === 0) {
              inputRef.current?.click();
              return;
            }
            void run();
          }}
        >
          {primaryLabel}
        </button>
        <a className="quiet-line" href="/pricing/">{s.proLink}</a>
      </div>

      <div className="state-working" hidden={!grouped.working}>
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <div className="progress-fill" style={{ width: `${progress}%` }} />
        </div>
        <p className="quiet">{stage || s.progressDecode}</p>
        <a className="quiet-line" href="/pricing/">{s.proLink}</a>
      </div>

      <div className="results" data-tool-output data-state={results.length > 0 ? "has-results" : "empty"}>
        {results.length > 0 && (<>
          {results.map((r) => {
            const a = r.analysis;
            const lowConf = a ? a.confidence < 0.7 : false;
            return (
              <article key={r.id} className="card" data-result-card>
                {r.ok && a ? (
                  <>
                    <h3 className="card-name">{r.name}</h3>
                    <div className="card-grid">
                      <div className="bpm">
                        <span className="num">{shownBpm(r)}</span>
                        <span className="unit">{s.bpmUnit}</span>
                      </div>
                      <div className="facts">
                        <div className="facts-row">
                          <span className="facts-label">{s.octave}</span>
                          <div className="pills" role="group" aria-label={s.octave}>
                            <button type="button" className="pill" aria-pressed={r.octavePill === 0.5} onClick={() => setPill(r.id, 0.5)}>÷2</button>
                            <button type="button" className="pill" aria-pressed={r.octavePill === 1} onClick={() => setPill(r.id, 1)}>1×</button>
                            <button type="button" className="pill" aria-pressed={r.octavePill === 2} onClick={() => setPill(r.id, 2)}>2×</button>
                          </div>
                          <span className="quiet">{r.octavePill === 0.5 ? s.octaveHalf : r.octavePill === 2 ? s.octaveDouble : s.octaveNormal}</span>
                        </div>
                        <div className="facts-row">
                          <span className="facts-label">{s.keyLabel}</span>
                          <span className="keyval">
                            {a.key} <span className="camelot">{a.camelot}</span>
                          </span>
                        </div>
                        <div className="facts-row">
                          <span className="facts-label">{s.confidence}</span>
                          <span className="num conf">{a.confidence.toFixed(2)}</span>
                          {lowConf && <span className="lowconf">{s.lowConfidenceNote}</span>}
                        </div>
                        <div className="facts-row">
                          <span className="facts-label">{s.suggestLabel}</span>
                          <span className="quiet">{tpl(s.tempoAdvice, { band: a.band })}</span>
                        </div>
                      </div>
                    </div>
                    <div className="card-acts">
                      <button type="button" className="textbtn" onClick={() => void copyOne(r)}>
                        {copiedId === r.id ? s.copied : s.copy}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h3 className="card-name">{r.name}</h3>
                    <p className="errorline" role="alert">{r.error ?? s.errorUndecodable}</p>
                  </>
                )}
              </article>
            );
          })}
          {grouped.done && (
            <div className="done-acts">
              <button type="button" className="btn btn-primary" onClick={exportCsv}>
                {s.exportCsv}
              </button>
              <button type="button" className="btn btn-quiet" onClick={reset}>
                {s.again}
              </button>
              {elapsed && <p className="quiet">{elapsed}</p>}
            </div>
          )}
        </>)}
      </div>

      <div className="state-error" hidden={!grouped.error}>
        <p className="errorline" role="alert">
          <strong>{s.errorTitle}</strong> {s.errorUndecodable}
        </p>
      </div>
    </div>
  );
}
