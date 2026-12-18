import { Section, Closing, HeroTool, Faq } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import BpmKeyDetector from "./BpmKeyDetector";
import { uiStringsFor } from "@/lib/ui-strings";
import { Md, Paragraphs, TableBlock } from "./Copy";
import type { NativeRouteProps } from "./registry";

/** The home page: the tool first, then the sections in the approved order, then the FAQ. */
export default function HomePage({ route, content, config }: NativeRouteProps) {
  const homeConfig = { ...config, brandName: "BPM Finder" };
  const s = uiStringsFor(config.language ?? "zh-CN");
  const sections = content.sections ?? [];
  const start = sections.find(sec => sec.id === "start");
  const faq = content.faq ?? [];

  return (
    <>
      <a className="skip-link" href="#tool">
        跳到工具
      </a>
      <SiteHeader config={homeConfig} />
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
          <Section key={sec.id} id={sec.id} title={sec.title}>
            {sec.id === "use-cases" && (
              <div><img className="scene-photo" src="/images/studio-desk.png" alt="" loading="lazy" width="640" height="180" /></div>
            )}
            {sec.table && sec.body ? (
              <div className="ss-switcher">
                <div className="ss-flow"><Paragraphs text={sec.body} /></div>
                <TableBlock table={sec.table} />
              </div>
            ) : sec.body ? <Paragraphs text={sec.body} /> : sec.table ? <TableBlock table={sec.table} /> : null}
            {sec.steps?.length ? (
              <ol className="steps">
                {sec.steps.map((st, i) => (
                  <li key={st.title ?? i}>
                    <span className="step-title">{st.title}</span>
                    <span className="step-body"><Md text={st.body ?? ""} /></span>
                  </li>
                ))}
              </ol>
            ) : null}
            {sec.items?.length ? (
              <ul className="points">
                {sec.items.map((it, i) => (
                  <li key={it.title ?? i}>
                    <span className="step-title">{it.title}</span>
                    <span className="step-body">
                      <Md text={it.body ?? ""} />
                    </span>
                  </li>
                ))}
              </ul>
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
      <SiteFooter config={homeConfig} />
    </>
  );
}
