// Runtimes without a native rate-limit binding use the same 120/minute
// budget per isolate. Bound memory and reject new keys when full.
const windows = new Map();
function localLimit(key) {
  const now = Date.now();
  for (const [id, bucket] of windows) {
    if (bucket.until > now) break;
    windows.delete(id);
  }
  let bucket = windows.get(key);
  if (!bucket) {
    if (windows.size >= 4096) return false;
    bucket = { until: now + 60000, count: 0 };
    windows.set(key, bucket);
  }
  return ++bucket.count <= 120;
}

export async function collectEvent(request, env) {
  const reject = status => Response.json({error:'invalid_event'}, {status});
  if (request.method !== 'POST') return reject(405);
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return reject(403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reject(415);
  if (Number(request.headers.get('content-length')) > 4096) return reject(413);
  const visitor = request.headers.get('x-shipsite-qa-visit') || request.headers.get('CF-Connecting-IP') || 'unknown';
  const allowed = env.EVENT_LIMIT ? (await env.EVENT_LIMIT.limit({key: visitor})).success : localLimit(visitor);
  if (!allowed) return Response.json({error:'rate_limited'}, {status:429});
  const reader = request.body?.getReader();
  if (!reader) return reject(400);
  const decoder = new TextDecoder();
  let size = 0, text = '';
  for (;;) {
    const {value, done} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 4096) { await reader.cancel(); return reject(413); }
    text += decoder.decode(value, {stream:true});
  }
  let event;
  try { event = JSON.parse(text + decoder.decode()); } catch { return reject(400); }
  const {name, path, props = {}} = event ?? {};
  if (typeof name !== 'string' || !/^[a-z][a-z0-9_]{1,39}$/.test(name) ||
      typeof path !== 'string' || !/^\/(?!\/)[^?#\s\\]{0,255}$/.test(path) ||
      !props || typeof props !== 'object' || Array.isArray(props) || Object.keys(props).length > 16 ||
      !Object.entries(props).every(([k,v]) => /^[a-z][a-z0-9_]{0,39}$/.test(k) &&
        (typeof v === 'boolean' || Number.isFinite(v) || (typeof v === 'string' && v.length <= 128)))) return reject(400);
  if (name === 'purchase' || name === 'refund') return reject(403); // Recorded only by verified webhooks.
  const id = 'evt_' + Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2,'0')).join('');
  await env.DB.prepare('INSERT INTO shipsite_events (id,name,path,props,occurred_at,sid) VALUES (?,?,?,?,?,?)')
    .bind(id,name,path,JSON.stringify(props),new Date().toISOString(),'').run();
  return Response.json({ok:true, id}, {status:201});
}
