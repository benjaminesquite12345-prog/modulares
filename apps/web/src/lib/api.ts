'use client';

/** Error de la API con el código estable que devuelve el servidor. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

let refreshing: Promise<boolean> | null = null;

async function tryRefresh(): Promise<boolean> {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', headers: { 'x-modulares-csrf': '1' }, credentials: 'same-origin' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/**
 * Cliente de la API. Envía la cabecera anti-CSRF y, si la sesión de 15 minutos
 * venció, la renueva una vez de forma transparente.
 */
export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('x-modulares-csrf', '1');
  let body = init.body;
  if (init.json !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(init.json);
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { ...init, headers, body, credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'NETWORK', 'network');
  }
  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    if (await tryRefresh()) return api<T>(path, init, false);
  }
  if (res.status === 401 && retry && path === '/auth/me') {
    if (await tryRefresh()) return api<T>(path, init, false);
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { code?: string; message?: string; details?: unknown };
    throw new ApiError(res.status, data.code ?? (res.status === 429 ? 'TOO_MANY_REQUESTS' : res.status === 413 ? 'FILE_TOO_LARGE' : 'UNKNOWN'), data.message ?? res.statusText, data.details);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
