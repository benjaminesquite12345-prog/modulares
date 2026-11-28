import type { Locale } from '@modulares/contracts';

type Tpl = (p: Record<string, string>) => { subject: string; text: string };

const T: Record<string, Record<Locale, Tpl>> = {
  verifyEmail: {
    es: (p) => ({
      subject: 'MODULARES: confirma tu correo',
      text: `Hola ${p.name}:\n\nConfirma tu correo con este enlace (vence en 24 horas):\n${p.link}\n\nDespués, un administrador debe aprobar tu acceso.`,
    }),
    en: (p) => ({
      subject: 'MODULARES: confirm your email',
      text: `Hello ${p.name},\n\nConfirm your email with this link (expires in 24 hours):\n${p.link}\n\nAn administrator must then approve your access.`,
    }),
  },
  loginCode: {
    es: (p) => ({
      subject: `MODULARES: tu código de acceso es ${p.code}`,
      text: `Tu código de verificación es ${p.code}. Vence en 10 minutos.\nSi no intentaste iniciar sesión, cambia tu contraseña.`,
    }),
    en: (p) => ({
      subject: `MODULARES: your access code is ${p.code}`,
      text: `Your verification code is ${p.code}. It expires in 10 minutes.\nIf you did not try to sign in, change your password.`,
    }),
  },
  resetPassword: {
    es: (p) => ({
      subject: 'MODULARES: restablece tu contraseña',
      text: `Hola ${p.name}:\n\nPara crear una contraseña nueva usa este enlace (vence en 1 hora):\n${p.link}\n\nSi no lo solicitaste, ignora este mensaje.`,
    }),
    en: (p) => ({
      subject: 'MODULARES: reset your password',
      text: `Hello ${p.name},\n\nTo create a new password use this link (expires in 1 hour):\n${p.link}\n\nIf you did not request it, ignore this message.`,
    }),
  },
  accountApproved: {
    es: (p) => ({ subject: 'MODULARES: tu acceso fue aprobado', text: `Hola ${p.name}:\n\nYa puedes iniciar sesión en ${p.company}.` }),
    en: (p) => ({ subject: 'MODULARES: your access was approved', text: `Hello ${p.name},\n\nYou can now sign in to ${p.company}.` }),
  },
};

export function renderMail(key: keyof typeof T, locale: string, params: Record<string, string>) {
  const l: Locale = locale === 'en' ? 'en' : 'es';
  return T[key]![l](params);
}
