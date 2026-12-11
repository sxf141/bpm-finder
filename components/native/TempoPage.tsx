import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Section } from "@/components/Layout";
import { Paragraphs, FaqList } from "./Copy";
import { TapPad } from "./TapPad";
import type { NativeRouteProps } from "./registry";
import './tempo.css';

export default function TempoPage({route,content,config}: NativeRouteProps) {
  return <><SiteHeader config={config}/><main id="main" className="tempo-page">
    <Section title={content.h1} level={1} lead={content.heroText}>{route.contentKey === 'tap-tempo' ? <TapPad/> : null}</Section>
    {content.sections?.map(s => <Section key={s.id} id={s.id} title={s.title}><Paragraphs text={s.body ?? ''}/></Section>)}
    <FaqList faq={content.faq ?? []}/>
    <div className="ss-container"><p>内容更新：<time dateTime={route.lastModified}>{route.lastModified}</time></p></div>
  </main><SiteFooter config={config}/></>;
}
