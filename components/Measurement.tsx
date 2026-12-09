"use client";

import {useEffect} from 'react';
import {usePathname} from 'next/navigation';
import {reportEvent, type Props} from '@/lib/measurement';

type Tags = {ga4?: string; gtm?: string; clarity?: string; cloudflare?: string; plausible?: {src:string; domain:string}};
let loaded = false;
function loadTags(tags: Tags) {
  if (loaded || process.env.NEXT_PUBLIC_BUILD_ENV !== 'production') return;
  loaded = true;
  function script(src: string, attributes: Record<string,string> = {}) {
    const tag = document.createElement('script');
    tag.async = true;
    tag.src = src;
    for (const [key,value] of Object.entries(attributes)) tag.setAttribute(key,value);
    document.head.append(tag);
  }
  if (tags.ga4 || tags.gtm) window.dataLayer ??= [];
  if (tags.ga4) {
    window.gtag = function () { window.dataLayer!.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', tags.ga4, {send_page_view:false});
    script('https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(tags.ga4));
  }
  if (tags.gtm) {
    window.dataLayer!.push({'gtm.start':Date.now(),event:'gtm.js'});
    script('https://www.googletagmanager.com/gtm.js?id='+encodeURIComponent(tags.gtm));
  }
  if (tags.clarity) {
    window.clarity ??= function () { (window.clarity!.q ??= []).push(arguments); };
    script('https://www.clarity.ms/tag/'+encodeURIComponent(tags.clarity));
  }
  if (tags.plausible?.src && tags.plausible.domain) {
    window.plausible ??= function () { (window.plausible!.q ??= []).push(arguments); };
    script(tags.plausible.src, {'data-domain':tags.plausible.domain});
  }
  if (tags.cloudflare) script('https://static.cloudflareinsights.com/beacon.min.js', {'data-cf-beacon':JSON.stringify({token:tags.cloudflare})});
}
let lastPath: string | undefined;
export default function Measurement({analyticsTags}: {analyticsTags: Tags}) {
  const pathname = usePathname();
  useEffect(() => {
    loadTags(analyticsTags);
    if (lastPath === pathname) return;
    const props: Props = {};
    if (!lastPath) {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const referrer = document.referrer ? new URL(document.referrer).hostname : '';
      if (nav?.type !== 'reload' && (!referrer || referrer !== location.hostname)) {
        props.entrance = true;
        if (referrer) props.referrer = referrer.slice(0,128);
        const source = new URL(location.href).searchParams.get('utm_source');
        if (source) props.utm_source = source.slice(0,128);
      }
    }
    lastPath = pathname;
    reportEvent('page_view',props);
  }, [analyticsTags,pathname]);
  return null;
}
