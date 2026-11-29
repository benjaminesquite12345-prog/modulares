import { Inject, Injectable, Logger } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import nodemailer, { type Transporter } from 'nodemailer';
import { CONFIG, type AppConfig } from '../config/config';

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
}

/**
 * Adaptador de correo. En local usa SMTP hacia Mailpit (no envía correos reales).
 * En pruebas usa memoria. El proveedor de producción está pendiente (Q-2).
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter?: Transporter;
  /** Solo se llena con MAIL_TRANSPORT=memory (pruebas). */
  readonly outbox: OutgoingMail[] = [];

  /** Entorno de revisión: códigos y enlaces se muestran en pantalla en vez de enviarse. */
  get reviewMode(): boolean {
    return this.cfg.MAIL_TRANSPORT === 'screen';
  }

  constructor(@Inject(CONFIG) private readonly cfg: AppConfig) {
    if (cfg.MAIL_TRANSPORT === 'screen') {
      this.logger.warn('MODO REVISIÓN: los códigos de acceso se muestran en pantalla. No usar con datos reales.');
    }
    if (cfg.MAIL_TRANSPORT === 'smtp') {
      this.transporter = nodemailer.createTransport({ host: cfg.SMTP_HOST, port: cfg.SMTP_PORT, secure: false });
    }
  }

  async send(mail: OutgoingMail): Promise<void> {
    // Revisión: no se envía nada; los servicios devuelven el código o enlace en la respuesta.
    if (this.cfg.MAIL_TRANSPORT === 'screen') return;
    if (this.cfg.MAIL_TRANSPORT === 'memory') {
      this.outbox.push(mail);
      return;
    }
    if (this.cfg.MAIL_TRANSPORT === 'file') {
      // Desarrollo sin Docker: cada correo queda como archivo de texto local.
      await mkdir(this.cfg.MAIL_FILE_DIR, { recursive: true });
      const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-${mail.to.replace(/[^a-z0-9@._-]/gi, '_')}.txt`;
      await writeFile(path.join(this.cfg.MAIL_FILE_DIR, name), `Para: ${mail.to}\nAsunto: ${mail.subject}\n\n${mail.text}\n`);
      return;
    }
    if (this.cfg.MAIL_TRANSPORT === 'brevo') {
      await this.sendBrevo(mail);
      this.logger.log(`Correo enviado: "${mail.subject}"`);
      return;
    }
    if (!this.transporter) return;
    await this.transporter.sendMail({ from: this.cfg.MAIL_FROM, ...mail });
    // No se registra el contenido: puede incluir códigos o enlaces de un solo uso.
    this.logger.log(`Correo enviado: "${mail.subject}"`);
  }

  /**
   * Brevo por HTTPS: sirve en alojamientos que bloquean los puertos SMTP
   * (por ejemplo, el plan gratuito de Render).
   */
  private async sendBrevo(mail: OutgoingMail): Promise<void> {
    const m = this.cfg.MAIL_FROM.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
    const sender = m ? { name: m[1] || 'MODULARES', email: m[2]! } : { name: 'MODULARES', email: this.cfg.MAIL_FROM.trim() };
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': this.cfg.BREVO_API_KEY!, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender, to: [{ email: mail.to }], subject: mail.subject, textContent: mail.text }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      // Solo el estado y el código de error del proveedor; nunca el contenido del correo.
      const body = (await res.json().catch(() => ({}))) as { code?: string };
      throw new Error(`Brevo rechazó el envío: ${res.status} ${body.code ?? ''}`.trim());
    }
  }
}
