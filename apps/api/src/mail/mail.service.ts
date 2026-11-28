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

  constructor(@Inject(CONFIG) private readonly cfg: AppConfig) {
    if (cfg.MAIL_TRANSPORT === 'smtp') {
      this.transporter = nodemailer.createTransport({ host: cfg.SMTP_HOST, port: cfg.SMTP_PORT, secure: false });
    }
  }

  async send(mail: OutgoingMail): Promise<void> {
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
    if (!this.transporter) return;
    await this.transporter.sendMail({ from: this.cfg.MAIL_FROM, ...mail });
    // No se registra el contenido: puede incluir códigos o enlaces de un solo uso.
    this.logger.log(`Correo enviado: "${mail.subject}"`);
  }
}
