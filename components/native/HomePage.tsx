import { Section, Closing, HeroTool, Faq } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import BpmKeyDetector from "./BpmKeyDetector";
import { uiStringsFor } from "@/lib/ui-strings";
import { Md, Paragraphs, TableBlock } from "./Copy";
import type { NativeRouteProps } from "./registry";

/** The home page: the tool first, then the sections in the approved order, then the FAQ. */
export default function HomePage({ route, content, config }: NativeRouteProps) {
  const s = uiStringsFor(config.language ?? "zh-CN");
  const sections = content.sections ?? [];
  const start = sections.find(sec => sec.id === "start");
  const faq = content.faq ?? [];

  return (
    <>
      <a className="skip-link" href="#tool">
        跳到工具
      </a>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="tool-section" className="ss-section" title={content.h1} intro={<Md text={content.heroText ?? ""} />}>
          <div className="ss-sidebar scene-pair" data-direction="rtl">
            <div><img className="scene-photo" src="/images/hero-booth.png" alt="" width="280" height="320" /></div>
            <div role="group" aria-label={s.toolLabel}>
              <BpmKeyDetector strings={s} />
            </div>
          </div>
        </HeroTool>

        {sections.filter(sec => sec !== start).map((sec) => (
          <Section key={sec.id} id={sec.id} title={sec.title} aside={
            sec.id === "use-cases" ? (
              <img className="scene-photo" src="/images/studio-desk.png" alt="" loading="lazy" width="640" height="180" />
            ) : sec.id === "tempo-check" ? (
              <TableBlock compact table={{ columns: ["12 秒内的拍数", "BPM"], rows: [["17", "85"], ["34", "170"]].map(cells => ({ cells })) }} />
            ) : sec.id === "how-it-works" ? (
              <TableBlock compact table={{ columns: ["30 秒内的拍数", "BPM"], rows: [["45", "90"], ["60", "120"], ["75", "150"]].map(cells => ({ cells })) }} />
            ) : sec.id === "key-and-bpm" ? (
              <TableBlock compact table={{ columns: ["试听结果", "下一步"], rows: [["人声重叠时刺耳", "错开人声"], ["从鼓点切入顺畅", "换衔接点"], ["旋律仍不协调", "换歌"]].map(cells => ({ cells })) }} />
            ) : undefined
          }>
            {sec.body && <div className="ss-head"><Paragraphs text={sec.body} /></div>}
            {sec.table && <TableBlock table={sec.table} />}
            {sec.steps?.length ? (
              <div><ol className="steps">
                {sec.steps.map((st, i) => (
                  <li key={st.title ?? i}>
                    <span className="step-title">{st.title}</span>
                    <span className="step-body"><Md text={st.body ?? ""} /></span>
                  </li>
                ))}
              </ol></div>
            ) : null}
            {sec.items?.length ? (
              <div><ul className="points">
                {sec.items.map((it, i) => (
                  <li key={it.title ?? i}>
                    <span className="step-title">{it.title}</span>
                    <span className="step-body">
                      <Md text={it.body ?? ""} />
                    </span>
                  </li>
                ))}
              </ul></div>
            ) : null}
          </Section>
        ))}

        {faq.length ? (
          <Section id="faq" title="常见问题">
            <Faq items={faq.map(q => ({ question: q.question, answer: <Md text={q.answer} /> }))} />
          </Section>
        ) : null}

        {/* The page ends back at the tool. */}
        <Closing
          id="cta"
          title={<span id="start">{start?.title}</span>}
          line={start?.body}
          action={
            <a className="btn btn-primary" href="#tool">
              拖入文件，开始测 BPM
            </a>
          }
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
