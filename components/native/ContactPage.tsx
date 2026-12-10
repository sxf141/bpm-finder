import { Section } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { PageHead, SectionBody } from "./Copy";
import ContactForm from "./ContactForm";
import type { NativeRouteProps } from "./registry";

/** Contact: the form where the eye lands, then what to write and what we cannot help with. */
export default function ContactPage({ route, content, config }: NativeRouteProps) {
  const sections = content.sections ?? [];
  const formSection = (
    <Section id="form" title="给我们留言">
      <ContactForm />
    </Section>
  );
  const rest = sections.map((sec) => (
    <Section key={sec.id} id={sec.id} title={sec.title}>
      <SectionBody sec={sec} />
    </Section>
  ));

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <PageHead content={content} />
        {formSection}
        {rest}
        <p className="container quiet">内容更新：<time dateTime={route.lastModified}>{route.lastModified}</time></p>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
