/* 页面访问记录中间件：仅记录 HTML 页面 GET 请求，忽略 /api/* 与静态资源；
 * 同 IP 同路径 5 分钟内去重，写入 D1 visit_logs，失败不影响页面响应。
 */

async function logVisit(request, db, pathname) {
  const ip = request.headers.get('CF-Connecting-IP')
    || (request.headers.get('X-Forwarded-For') || '').split(',')[0].trim()
    || '';
  const ua = String(request.headers.get('User-Agent') || '').slice(0, 300);
  const referer = String(request.headers.get('Referer') || '').slice(0, 300);
  const country = (request.cf && request.cf.country) || request.headers.get('CF-IPCountry') || '';
  const isMobile = /mobile|iphone|ipad|android/i.test(ua) ? 1 : 0;
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const last = await db.prepare(
    'SELECT created_at FROM visit_logs WHERE ip = ? AND path = ? ORDER BY id DESC LIMIT 1'
  ).bind(ip, pathname).first();
  if (last && last.created_at) {
    const lastMs = Date.parse(last.created_at);
    if (!Number.isNaN(lastMs) && nowMs - lastMs < 5 * 60 * 1000) return;
  }
  await db.prepare(
    'INSERT INTO visit_logs (ip, country, path, referer, ua, is_mobile, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind(ip, country, pathname, referer, ua, isMobile, now).run();
}

export async function onRequest(context) {
  const { request, env } = context;
  const db = env && env.DB;
  if (db && request.method === 'GET') {
    const pathname = new URL(request.url).pathname;
    const isAsset = /\.(?:js|mjs|css|png|jpe?g|webp|gif|svg|ico|glb|gltf|map|woff2?|ttf|json|kicad_pcb|kicad_prl|pdf|txt|xml)$/i.test(pathname);
    if (!pathname.startsWith('/api/') && !isAsset) {
      const task = logVisit(request, db, pathname).catch(() => {});
      if (context.waitUntil) context.waitUntil(task);
    }
  }
  return context.next();
}
