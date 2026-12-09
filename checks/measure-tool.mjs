// Independent measurement: the tool's tempo answer against click tracks of exactly
// known BPM, run in the deployed site's own browser page. Prints MEASURE lines.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const URL_ = process.env.SHIPSITE_URL;
if (!URL_) { console.error("SHIPSITE_URL not set"); process.exit(1); }

function clickWav(bpm, seconds) {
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

let allOk = true;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(URL_ + "/", { waitUntil: "networkidle" });

for (const bpm of [80, 120, 174]) {
  const file = path.join(process.cwd(), ".cache", `click-${bpm}.wav`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, clickWav(bpm, 10));
  await page.locator('input[type="file"]').setInputFiles(file);
  await page.locator("[data-primary-action]").click();
  await page.locator(".num").first().waitFor({ timeout: 120000 });
  const shown = parseFloat(await page.locator(".num").first().textContent());
  const good = Math.abs(shown - bpm) <= 2 || Math.abs(shown - bpm / 2) <= 2 || Math.abs(shown - bpm * 2) <= 2;
  if (!good) allOk = false;
  console.log(`MEASURE {"name":"tempo ${bpm} bpm click","ok":${good},"value":${shown},"unit":"BPM","detail":"truth ${bpm}, half/double allowed"}`);
  // reset
  await page.locator("button", { hasText: /再|Again|重新/i }).first().click();
}

// key detection sanity: a simple sustained major triad on C (C3 E3 G3)
{
  const sr = 44100, n = sr * 6;
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const v = 0.5 * Math.sin(2 * Math.PI * 130.81 * t) + 0.4 * Math.sin(2 * Math.PI * 164.81 * t) + 0.4 * Math.sin(2 * Math.PI * 196.0 * t);
    data.writeInt16LE(Math.round(v * 32767 * 0.5), i * 2);
  }
  const hdr = Buffer.alloc(44);
  hdr.write("RIFF", 0); hdr.writeUInt32LE(36 + data.length, 4); hdr.write("WAVE", 8);
  hdr.write("fmt ", 12); hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(1, 22);
  hdr.writeUInt32LE(sr, 24); hdr.writeUInt32LE(sr * 2, 28); hdr.writeUInt16LE(2, 32); hdr.writeUInt16LE(16, 34);
  hdr.write("data", 36); hdr.writeUInt32LE(data.length, 40);
  const file = path.join(process.cwd(), ".cache", "c-major.wav");
  fs.writeFileSync(file, Buffer.concat([hdr, data]));
  await page.locator('input[type="file"]').setInputFiles(file);
  await page.locator("[data-primary-action]").click();
  await page.locator(".keyval").first().waitFor({ timeout: 120000 });
  const key = (await page.locator(".keyval").first().textContent()).trim();
  const good = /^(C(?!#)|C\b)/.test(key) && !key.includes("m");
  if (!good) allOk = false;
  console.log(`MEASURE {"name":"C major triad key","ok":${good},"value":"${key}","unit":"key","detail":"truth C major"}`);
}

await browser.close();
process.exit(allOk ? 0 : 1);
