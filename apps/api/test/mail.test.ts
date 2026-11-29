import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config';
import { MailService } from '../src/mail/mail.service';

const base = {
  NODE_ENV: 'test',
  DATABASE_APP_URL: 'postgres://x',
  JWT_SECRET: 'x'.repeat(32),
  CODE_SECRET: 'y'.repeat(32),
};

afterEach(() => vi.unstubAllGlobals());

describe('correo por Brevo', () => {
  it('exige la clave de la API', () => {
    expect(() => loadConfig({ ...base, MAIL_TRANSPORT: 'brevo' })).toThrow(/BREVO_API_KEY/);
  });

  it('envía por HTTPS con remitente, destinatario y texto', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"messageId":"1"}', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const mail = new MailService(loadConfig({ ...base, MAIL_TRANSPORT: 'brevo', BREVO_API_KEY: 'k', MAIL_FROM: 'MODULARES <avisos@ejemplo.com>' }));
    await mail.send({ to: 'ana@ejemplo.com', subject: 'Código', text: 'Tu código es 123456' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.headers['api-key']).toBe('k');
    expect(JSON.parse(init.body)).toEqual({
      sender: { name: 'MODULARES', email: 'avisos@ejemplo.com' },
      to: [{ email: 'ana@ejemplo.com' }],
      subject: 'Código',
      textContent: 'Tu código es 123456',
    });
  });

  it('un rechazo del proveedor se reporta sin incluir el contenido', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"code":"unauthorized"}', { status: 401 })));
    const mail = new MailService(loadConfig({ ...base, MAIL_TRANSPORT: 'brevo', BREVO_API_KEY: 'k' }));
    const err = await mail.send({ to: 'a@b.com', subject: 'S', text: 'secreto 999999' }).catch((e: Error) => e);
    expect(String(err)).toContain('401 unauthorized');
    expect(String(err)).not.toContain('999999');
  });
});
