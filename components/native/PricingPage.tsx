import { Section, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Md, Paragraphs, PageHead, TableBlock, FaqList, SectionBody } from "./Copy";
import type { NativeRouteProps } from "./registry";

/** Pricing: the three tiers as cards, the difference table, the FAQ, back to the tool. */
export default function PricingPage({ route, content, config }: NativeRouteProps) {
  const sections = content.sections ?? [];
  const byId = new Map(sections.map((s) => [s.id, s]));
  const plans = byId.get("plans");
  const rest = sections.filter((s) => !["plans", "cta", "faq"].includes(s.id));

  return (
    <>
      <a className="skip-link" href="#main">
        跳到正文
      </a>
      <SiteHeader config={config} />
      <main id="main">
        <PageHead content={content} />

        {plans ? (
          <Section id={plans.id} title={plans.title}>
            {plans.body ? <Paragraphs text={plans.body} /> : null}
            <div className="ss-sidebar scene-pair" data-direction="rtl">
              <div><img className="scene-photo" src="/images/pricing-crate.png" alt="" width="224" height="224" /></div>
              <ul className="plan-cards">
              {(plans.items ?? []).map((p) => (
                <li key={p.title} className="plan-card">
                  <span className="plan-name">{p.title}</span>
                  <span className="plan-body">
                    <Md text={p.body ?? ""} />
                  </span>
                </li>
              ))}
              </ul>
            </div>
          </Section>
        ) : null}

        {rest.map((sec) => (
          <Section key={sec.id} id={sec.id} title={sec.title}>
            <SectionBody sec={sec} />
            {sec.table ? <TableBlock table={sec.table} /> : null}
          </Section>
        ))}

        <FaqList faq={content.faq ?? []} />

        <Closing
          id="cta"
          title="现在就测一首"
          line="选档之前先看结果：拖一首歌进工具，BPM、置信度和调性几秒内就在页面上，文件不离开你的设备。"
          action={
            <a className="btn btn-primary" href="/">
              先去免费测一首
            </a>
          }
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
