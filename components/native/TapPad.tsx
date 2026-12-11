"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { tempoFromPeriod } from "@/lib/tempo";

import { track } from "@/lib/shipsite-events";

export function TapPad() {
  const [beats, setBeats] = useState({ n: 0, last: 0, elapsed: 0 });
  const pad = useRef<HTMLButtonElement>(null);
  const attempt = useRef("");
  const tap = useCallback(() => {
    if (!attempt.current) {
      attempt.current = crypto.randomUUID();
      track("task_start", {tool: "tap-tempo", attempt_id: attempt.current});
    }
    const now = performance.now();
    setBeats(b => ({ n: b.n + 1, last: now, elapsed: b.elapsed + (b.n ? now - b.last : 0) }));
  }, []);
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
      if (e.target instanceof HTMLElement && e.target !== pad.current && e.target.closest("button,a,input,textarea,select,[contenteditable=true]")) return;
      e.preventDefault();
      if (!e.repeat) tap();
    };
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  }, [tap]);
  return <div className="tap-console">
    <output>{beats.n < 2 ? beats.n ? '再打一下' : '等待第一拍' : `${tempoFromPeriod(beats.elapsed / (beats.n - 1), 1000).toFixed(1)} BPM`}</output>
    <button ref={pad} type="button" className="btn btn-primary tap-pad" onClick={tap}>打拍</button>
    <div className="tap-meta"><span>已打 {beats.n} 拍</span><button type="button" className="btn" disabled={!beats.n} onClick={() => {attempt.current = "";setBeats({n:0,last:0,elapsed:0});pad.current?.focus();}}>重新开始</button></div>
  </div>;
}
