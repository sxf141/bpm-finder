import { Section, Closing } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { PageHead, SectionBody, FaqList } from "./Copy";
import type { NativeRouteProps } from "./registry";

/** The legal pages share one plain reading layout: head, sections in order, FAQ, back to the tool. */
export default function LegalDoc({ route, content, config }: NativeRouteProps) {
  const sections = content.sections ?? [];
  const faq = content.faq ?? [];

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <PageHead content={content} />
        {sections.map((sec) => (
          <Section key={sec.id} id={sec.id} title={sec.title}>
            <SectionBody sec={sec} />
          </Section>
        ))}
        <FaqList faq={faq} />
        <Closing
          id="cta"
          title="回到 BPM 查找器"
          line="看完政策，随时回来测歌：拖入 mp3、wav 或 flac，BPM 和调性几秒内就在页面上。"
          action={
            <a className="btn btn-primary" href="/">
              去测一首歌
            </a>
          }
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
