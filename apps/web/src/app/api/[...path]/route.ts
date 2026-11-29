import type { NextRequest } from 'next/server';

/**
 * Proxy de /api/* hacia la API. Se resuelve en tiempo de ejecución (API_URL),
 * así la misma compilación sirve en cualquier entorno, y la web y la API
 * comparten origen para que las cookies de sesión sean de primera parte.
 */
export const dynamic = 'force-dynamic';

const FORWARD_REQUEST = ['cookie', 'content-type', 'x-modulares-csrf', 'user-agent', 'accept', 'accept-language'];
const FORWARD_RESPONSE = ['content-type', 'content-disposition', 'cache-control', 'x-content-type-options'];

async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const base = process.env.API_URL ?? 'http://localhost:4000';
  const { path } = await ctx.params;
  const target = `${base}/api/${path.map(encodeURIComponent).join('/')}${req.nextUrl.search}`;
  const headers = new Headers();
  for (const h of FORWARD_REQUEST) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) headers.set('x-forwarded-for', fwd);
  const hasBody = !['GET', 'HEAD'].includes(req.method);
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: req.method,
      headers,
      body: hasBody ? await req.arrayBuffer() : undefined,
      redirect: 'manual',
      cache: 'no-store',
    });
  } catch {
    return Response.json({ code: 'API_UNAVAILABLE', message: 'API no disponible' }, { status: 502 });
  }
  const out = new Headers();
  for (const h of FORWARD_RESPONSE) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  for (const c of upstream.headers.getSetCookie()) out.append('set-cookie', c);
  return new Response(upstream.status === 204 ? null : upstream.body, { status: upstream.status, headers: out });
}

export { proxy as GET, proxy as POST, proxy as PATCH, proxy as PUT, proxy as DELETE };
