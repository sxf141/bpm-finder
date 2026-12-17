import { Section, Closing, HeroTool, Faq } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import BpmKeyDetector from "./BpmKeyDetector";
import { uiStringsFor } from "@/lib/ui-strings";
import { Md, Paragraphs } from "./Copy";
import type { NativeRouteProps } from "./registry";

/** The home page: the tool first, then the sections in the approved order, then the FAQ. */
export default function HomePage({ route, content, config }: NativeRouteProps) {
  const s = uiStringsFor(config.language ?? "zh-CN");
  const sections = content.sections ?? [];
  const faq = content.faq ?? [];

  return (
    <>
      <a className="skip-link" href="#tool">
        跳到工具
      </a>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="tool-section" title={content.h1} intro={<Md text={content.heroText ?? ""} />}>
          <div role="group" aria-label={s.toolLabel}>
            <BpmKeyDetector strings={s} />
          </div>
        </HeroTool>

        {sections.map((sec) => (
          <Section key={sec.id} id={sec.id} title={sec.title}>
            {sec.body ? <Paragraphs text={sec.body} /> : null}
            {sec.steps?.length ? (
              <div className="ss-scroll">
                <table aria-labelledby={`${sec.id}-title`}>
                  <tbody>
                    {sec.steps.map((st, i) => (
                      <tr key={st.title ?? i}>
                        <th scope="row">{i + 1}. {st.title}</th>
                        <td><Md text={st.body ?? ""} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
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
            {sec.table ? (
              <figure className="table-figure">
                {sec.table.lastCheckedAt ? (
                  <figcaption className="quiet">
                    数据核对于 <time dateTime={String(sec.table.lastCheckedAt).slice(0, 10)}>{String(sec.table.lastCheckedAt).slice(0, 10)}</time>
                  </figcaption>
                ) : null}
                <div className="table-scroll">
                  <table>
                    {sec.table.caption ? <caption>{sec.table.caption}</caption> : null}
                    {sec.table.columns?.length ? (
                      <thead>
                        <tr>
                          {sec.table.columns.map((c) => (
                            <th key={c} scope="col">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                    ) : null}
                    <tbody>
                      {(sec.table.rows ?? []).map((row, ri) => (
                        <tr key={ri}>
                          {row.cells.map((cell, ci) => (ci === 0 ? <th key={ci} scope="row">{cell}</th> : <td key={ci}>{cell}</td>))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </figure>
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
          title="把歌拖进来，现在就测"
          line="拖入 mp3、wav 或 flac，几秒内看到 BPM、调性和置信度；文件不上传。"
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
