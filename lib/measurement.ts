type EventName = 'page_view' | 'task_start' | 'task_complete' | 'export' | 'checkout' | 'purchase';
export type Props = Record<string, string | number | boolean>;
declare global {
  interface Window {
    __shipsiteEvents?: Array<{name: EventName; path: string; at: string}>;
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    clarity?: ((...args: unknown[]) => void) & {q?: unknown[]};
    plausible?: ((name: string, options: {props: Props}) => void) & {q?: unknown[]};
  }
}
export function reportEvent(name: EventName, props: Props = {}) {
  const path = location.pathname;
  (window.__shipsiteEvents ??= []).push({name, path, at: new Date().toISOString()});
  const url = '/api/_site/events', body = JSON.stringify({name, path, props});
  if (!navigator.sendBeacon?.(url, new Blob([body], {type: 'application/json'}))) {
    void fetch(url, {method:'POST', headers:{'Content-Type':'application/json'}, body, keepalive:true})
      .then(r => r.body?.cancel()).catch(() => {});
  }
  if (process.env.NEXT_PUBLIC_BUILD_ENV === 'production') {
    window.gtag?.('event', name, props);
    if (name !== 'page_view') window.plausible?.(name, {props}); // Plausible tracks views itself.
    window.clarity?.('event', name);
    window.clarity?.('set', 'funnel_step', name);
  }
}
