import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Lee el último correo enviado a una dirección (la API los guarda como archivos en E2E). */
export async function lastMail(to: string): Promise<string> {
  const dir = process.env.E2E_MAIL_DIR!;
  for (let i = 0; i < 40; i++) {
    try {
      const files = readdirSync(dir).filter((f) => f.includes(to)).sort();
      const last = files.at(-1);
      if (last) return readFileSync(path.join(dir, last), 'utf8');
    } catch {
      /* la carpeta aún no existe */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No llegó correo para ${to}`);
}

export async function codeFor(to: string, after = 0): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const dir = process.env.E2E_MAIL_DIR!;
    const files = readdirSync(dir).filter((f) => f.includes(to)).sort();
    if (files.length > after) {
      const m = readFileSync(path.join(dir, files.at(-1)!), 'utf8').match(/\b(\d{6})\b/);
      if (m) return m[1]!;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No llegó código para ${to}`);
}

export function mailCount(to: string): number {
  try {
    return readdirSync(process.env.E2E_MAIL_DIR!).filter((f) => f.includes(to)).length;
  } catch {
    return 0;
  }
}
