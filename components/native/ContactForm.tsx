"use client";

import { useState } from "react";

/** The site's own contact form: posts to the Worker, which stores it in D1. */
export default function ContactForm() {
  const [status, setStatus] = useState("留言会通过站点自己的接口保存，站长会看到你的邮箱以便回复。");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setStatus("正在发送……");
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(data.get("email") ?? ""),
          message: String(data.get("message") ?? ""),
        }),
      });
      if (res.ok) {
        setStatus("已收到你的留言，已保存并送到站长手里。");
        form.reset();
      } else {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setStatus(`发送失败：${body?.error ?? "服务暂时不可用"}。请稍后再试。`);
      }
    } catch {
      setStatus("发送失败：网络错误。请稍后再试。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form data-shipsite-contact className="contact-form" onSubmit={onSubmit}>
      <div className="field">
        <label htmlFor="contact-email">你的邮箱（用于回复）</label>
        <input id="contact-email" type="email" name="email" required autoComplete="email" />
      </div>
      <div className="field">
        <label htmlFor="contact-message">留言</label>
        <textarea id="contact-message" name="message" rows={6} required />
      </div>
      <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
        {busy ? "正在发送……" : "发送留言"}
      </button>
      <p data-shipsite-status role="status" aria-live="polite" className="quiet">
        {status}
      </p>
    </form>
  );
}
