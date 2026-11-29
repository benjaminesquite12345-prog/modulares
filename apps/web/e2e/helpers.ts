import { expect, type Page } from '@playwright/test';
import { codeFor, mailCount } from './mail';

export const ADMIN_A = { user: 'admin.demo', email: 'admin.demo@demo.modulares.local' };

/** Inicia sesión con contraseña y el código que llega por correo. */
export async function signIn(page: Page, id: string, email: string, password: string) {
  const before = mailCount(email);
  await page.goto('/ingresar');
  await page.getByLabel('Usuario o correo electrónico').fill(id);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: 'Verificación en dos pasos' })).toBeVisible();
  await page.getByLabel('Código').fill(await codeFor(email, before));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await page.waitForURL('**/app');
}
