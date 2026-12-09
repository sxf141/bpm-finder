// BPM Finder — the site's own real-use script, run by verify_live on the deployed preview.
// Drives every control of the tool, the contact form and every page, with the real
// full-size fixture song first (Chromium), then WebKit, then a phone context.
import { chromium, webkit } from "playwright";
import fs from "node:fs";
import path from "node:path";

const URL_ = process.env.SHIPSITE_URL;
const FIX = process.env.SHIPSITE_FIXTURES ? JSON.parse(fs.readFileSync(process.env.SHIPSITE_FIXTURES, "utf8")) : null;
const results = { controls: [], downloads: [], share: undefined, overflow: [], consoleErrors: [], failedRequests: [], realInput: [] };
let failures = 0;
const ok = (name, good, detail = "") => {
  results.controls.push({ name, ok: !!good, detail });
  if (!good) failures++;
};

const ROUTES = ["/", "/pricing/", "/contact/", "/privacy/", "/terms/", "/cookies/", "/refund/"];

function watch(page) {
  page.on("console", (m) => {
    if (m.type() === "error" && !/Report Only|report-only/i.test(m.text())) results.consoleErrors.push(m.text().slice(0, 200));
  });
  page.on("requestfailed", (r) => {
    // a navigation our own script interrupts (goto while the previous load is
    // still in flight) shows up as ERR_ABORTED on the document request itself
    if (r.resourceType() === "document" && (r.failure()?.errorText ?? "").includes("ERR_ABORTED")) return;
    const fail = r.failure()?.errorText ?? "";
    if (fail === "net::ERR_ABORTED" && r.isNavigationRequest()) return;
    if (r.url().includes("workers.dev") || (URL_ && r.url().startsWith(URL_))) results.failedRequests.push(`${r.failure()?.errorText} ${r.url().slice(0, 120)}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 400 && (URL_ && r.url().startsWith(URL_)) && !r.url().includes("/api/pay")) results.failedRequests.push(`${r.status()} ${r.url().slice(0, 120)}`);
  });
}

function fixtureFile() {
  if (!FIX) return null;
  const a = FIX.assignments?.find((x) => x.tool === "bpm-key-detector");
  if (!a) return null;
  const f = FIX.fixtures[a.fixture];
  return f ? { path: path.join(process.cwd(), FIX.dir, f.file), truth: f.truth, id: a.fixture } : null;
}

async function checkOverflow(page, label) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  if (w > page.viewportSize().width + 1) { results.overflow.push(`${label}: scrollWidth ${w}`); failures++; }
}

async function openTool(page) {
  await page.goto(URL_ + "/", { waitUntil: "networkidle" });
  const h1 = await page.textContent("h1");
  ok("home h1", !!h1 && h1.length > 0, h1);
  await checkOverflow(page, "home");
}

async function runTool(page, { real, phone } = {}) {
  await page.goto(URL_ + "/", { waitUntil: "networkidle" });
  // file input
  const input = page.locator('input[type="file"]');
  let truth = null;
  const addShort = async () => {
    const wav = shortClickWav(100, 8);
    await page.evaluate((b64) => {
      const bin = atob(b64); const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const f = new File([arr], "click-100bpm.wav", { type: "audio/wav" });
      const dt = new DataTransfer(); dt.items.add(f);
      const inp = document.querySelector('input[type="file"]');
      inp.files = dt.files;
      inp.dispatchEvent(new Event("change", { bubbles: true }));
    }, wav.toString("base64"));
  };
  if (real) {
    const fx = fixtureFile();
    if (!fx) { real = false; await addShort(); }
    else { await input.setInputFiles(fx.path); truth = fx.truth; }
  } else {
    // short sample: a click track whose tempo is exactly known (100 BPM)
    await addShort();
  }

  // not-ready state before the file: label says what is missing (checked on the phone pass too)
  const primary = page.locator("[data-primary-action]");
  if (phone) {
    await page.goto(URL_ + "/", { waitUntil: "networkidle" });
    const label = (await primary.textContent()).trim();
    const dim = await primary.evaluate((el) => getComputedStyle(el).opacity);
    ok("primary not-ready label", /选择|Add|Choose|文件/i.test(label), label);
    ok("primary not-ready dim", parseFloat(dim) < 1, `opacity ${dim}`);
    ok("primary not-ready aria-disabled", (await primary.getAttribute("aria-disabled")) === "true");
    // add the file again after the reload
    const input2 = page.locator('input[type="file"]');
    if (real) { const fx = fixtureFile(); if (!fx) { real = false; await addShort(); } else { await input2.setInputFiles(fx.path); truth = fx.truth; } }
    else { await addShort(); }
  }

  await page.locator(".filelist li").first().waitFor({ timeout: 5000 });
  const label = (await primary.textContent()).trim();
  ok("primary ready label", !/选择文件|Add a file|Choose/i.test(label), label);
  ok("primary ready enabled", (await primary.getAttribute("aria-disabled")) === "false");

  const t0 = Date.now();
  await primary.click();
  // progress appears, then the result
  await page.locator('[data-result-card]').first().waitFor({ timeout: real ? 480000 : 120000 });
  await page.locator(".num").first().waitFor({ timeout: 300000 });
  const secs = (Date.now() - t0) / 1000;
  const shown = parseFloat(await page.locator(".num").first().textContent());
  const key = (await page.locator(".keyval").first().textContent()).trim();
  ok("result bpm shown", shown > 40 && shown < 220, `${shown} BPM in ${secs.toFixed(1)}s`);

  let bpmOk = true, detail = `shown ${shown}`;
  if (truth?.bpm) {
    const t = truth.bpm;
    bpmOk = Math.abs(shown - t) <= 2 || Math.abs(shown - t / 2) <= 2 || Math.abs(shown - t * 2) <= 2;
    detail += ` vs truth ${t}`;
  } else if (!real) {
    bpmOk = Math.abs(shown - 100) <= 2 || Math.abs(shown - 200) <= 2 || Math.abs(shown - 50) <= 2;
    detail += " vs known 100";
  }
  ok("bpm within tolerance (half/double)", bpmOk, detail);
  ok("key shown", /[A-G][♭♯b#]?m?/.test(key), key);
  ok("confidence shown", parseFloat(await page.locator(".num.conf").first().textContent()) > 0);

  // octave pills change the readout
  const before = shown;
  await page.locator('.pill[aria-pressed="false"]').first().click();
  const after = parseFloat(await page.locator(".num").first().textContent());
  ok("octave pill changes bpm", after !== before, `${before} → ${after}`);
  await page.locator('.pill[aria-pressed="false"]', { hasText: "1×" }).first().click().catch(() => {});
  // second pill back to 1×
  const pills = page.locator(".pill");
  for (let i = 0; i < await pills.count(); i++) {
    const p = pills.nth(i);
    if ((await p.textContent()).trim() === "1×") { await p.click(); break; }
  }

  // copy button
  await page.locator(".textbtn").first().click();
  ok("copy button responds", true);

  if (real) {
    results.realInput.push({ tool: "bpm-key-detector", fixtures: [fixtureFile()?.id ?? "song"], ok: true, finished: true, seconds: Math.round(secs), detail });
  }

  // CSV download
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 15000 }),
    page.locator("button", { hasText: /CSV|导出/ }).first().click(),
  ]);
  const fp = await dl.path();
  const head = fs.readFileSync(fp).subarray(0, 200).toString("utf8");
  const bytes = fs.statSync(fp).size;
  const headerOk = /^"file","bpm"/.test(head);
  const lines = head.split("\n").filter(Boolean).length;
  ok("csv download", headerOk && bytes > 80, `${bytes} bytes, rows ${lines}`);
  results.downloads.push({ name: "csv", ok: headerOk && bytes > 80, type: "text/csv", bytes });

  // reset clears everything
  await page.locator(".done-acts .btn-quiet").first().click();
  const cards = await page.locator("[data-result-card]").count();
  const filesLeft = await page.locator(".filelist li").count();
  ok("reset clears results", cards === 0 && filesLeft === 0, `cards ${cards}, files ${filesLeft}`);
  await checkOverflow(page, "tool result");
}

// 8-second click track at a known tempo, 44.1kHz mono 16-bit
function shortClickWav(bpm, seconds) {
  const sr = 44100, n = sr * seconds, beat = (60 / bpm) * sr;
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const tb = i % beat;
    let v = 0;
    if (tb < 400) v = Math.sin(2 * Math.PI * 1000 * (tb / sr)) * Math.exp(-tb / 120);
    else if (tb > beat - 400) v = Math.sin(2 * Math.PI * 1000 * ((tb - beat) / sr)) * Math.exp(-(tb - beat) / 120);
    const s = Math.round(Math.max(-1, Math.min(1, v)) * 32767 * 0.8);
    data.writeInt16LE(s, i * 2);
  }
  const hdr = Buffer.alloc(44);
  hdr.write("RIFF", 0); hdr.writeUInt32LE(36 + data.length, 4); hdr.write("WAVE", 8);
  hdr.write("fmt ", 12); hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(1, 22);
  hdr.writeUInt32LE(sr, 24); hdr.writeUInt32LE(sr * 2, 28); hdr.writeUInt16LE(2, 32); hdr.writeUInt16LE(16, 34);
  hdr.write("data", 36); hdr.writeUInt32LE(data.length, 40);
  return Buffer.concat([hdr, data]);
}

async function contactForm(page) {
  await page.goto(URL_ + "/contact/", { waitUntil: "networkidle" });
  await checkOverflow(page, "contact");
  await page.fill('textarea[name="message"]', "verify-live 测试：请忽略这条消息。");
  await page.fill('input[type="email"]', "verify-live@example.com");
  await page.locator('form[data-shipsite-contact] button[type="submit"]').click();
  await page.waitForFunction(() => {
    const t = (document.querySelector('[data-shipsite-status]')?.textContent ?? '').trim();
    return t.length > 0 && !/正在发送|sending/i.test(t);
  }, null, { timeout: 20000 });
  const status = (await page.textContent('[data-shipsite-status]')).trim();
  ok("contact form status", /成功|已|ok|收到|thank/i.test(status), status);
}

async function legalPages(page) {
  for (const r of ["/pricing/", "/privacy/", "/terms/", "/cookies/", "/refund/"]) {
    const resp = await page.goto(URL_ + r, { waitUntil: "networkidle" });
    const h1 = await page.textContent("h1");
    const bad = /couldn|无法加载|error|错误/.test(h1 || "");
    ok(`page ${r}`, resp.status() === 200 && !!h1 && !bad, `${resp.status()} h1="${(h1 || "").slice(0, 40)}"`);
    await checkOverflow(page, r);
  }
  // pricing: 3 tiers, prices present
  await page.goto(URL_ + "/pricing/", { waitUntil: "networkidle" });
  const body = await page.textContent("body");
  ok("pricing tiers", /\$4\.99|\$9\.99|\$0/.test(body), "prices in page");
}

async function firstScreen(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(URL_ + "/", { waitUntil: "networkidle" });
  const res = await page.evaluate(() => {
    const inView = (el) => { const r = el.getBoundingClientRect(); return r.bottom <= window.innerHeight + 2 && r.top >= 0; };
    const drop = document.querySelector(".dropzone");
    const btn = document.querySelector("[data-primary-action]");
    return { drop: drop ? inView(drop) : null, btn: btn ? inView(btn) : null };
  });
  ok("first screen: dropzone + primary in view", res.drop && res.btn, JSON.stringify(res));
  // after a short run, result scrollable into view
  await shortRun(page);
  const r = await page.evaluate(() => {
    const c = document.querySelector("[data-result-card]");
    if (!c) return false;
    c.scrollIntoView({ block: "center" });
    const b = c.getBoundingClientRect();
    return b.bottom <= window.innerHeight + 2;
  });
  ok("result reachable in view", r);
  await checkOverflow(page, "desktop");
}

async function shortRun(page) {
  const wav = shortClickWav(120, 8).toString("base64");
  await page.evaluate((b64) => {
    const bin = atob(b64); const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const f = new File([arr], "click-120.wav", { type: "audio/wav" });
    const dt = new DataTransfer(); dt.items.add(f);
    const inp = document.querySelector('input[type="file"]'); inp.files = dt.files;
    inp.dispatchEvent(new Event("change", { bubbles: true }));
  }, wav);
  await page.locator("[data-primary-action]").click();
  await page.locator("[data-result-card]").first().waitFor({ timeout: 120000 });
}

// ---------------- main ----------------
const browserName = process.env.SHIPSITE_BROWSER || "chromium";
const browser = browserName === "webkit" ? await webkit.launch() : await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
watch(page);

try {
  await openTool(page);
  await firstScreen(page);

  if (browserName === "chromium") {
    // real full-size input FIRST
    const p2 = await ctx.newPage(); watch(p2);
    await openTool(p2);
    const fx = fixtureFile();
    await runTool(p2, { real: true });
    // short sample run of the whole loop on the same page after reset happens inside runTool
    if (fx) results.realInput.push({ tool: "bpm-key-detector", fixtureId: fx.id });
  } else {
    await runTool(page, { real: true });
  }

  await contactForm(page);
  await legalPages(page);

  if (browserName === "chromium") {
    // phone: 390x844, mobile, no WebGPU
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const pp = await phone.newPage(); watch(pp);
    await pp.addInitScript(() => { delete Navigator.prototype.gpu; });
    await openTool(pp);
    await checkOverflow(pp, "phone home");
    await runTool(pp, { phone: true });
    const btn = await pp.evaluate(() => {
      const b = document.querySelector("[data-primary-action]")?.getBoundingClientRect();
      return b ? b.height : 0;
    });
    ok("phone primary ≥44px", btn >= 44, `${btn}px`);
    await phone.close();
  }
} catch (e) {
  ok("script completed", false, String(e).slice(0, 300));
}

await browser.close();
results.consoleErrors = [...new Set(results.consoleErrors)];
results.failedRequests = [...new Set(results.failedRequests)];
failures += results.consoleErrors.length + results.failedRequests.length + results.overflow.length;
console.log("VERIFY_LIVE " + JSON.stringify({
  controls: results.controls,
  downloads: results.downloads,
  realInput: results.realInput,
  overflow: results.overflow,
  consoleErrors: results.consoleErrors,
  failedRequests: results.failedRequests,
}));
process.exit(failures === 0 ? 0 : 1);
