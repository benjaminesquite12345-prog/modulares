import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { E2E_ADMIN_PASSWORD } from './global-setup';
import { lastMail } from './mail';
import { ADMIN_A, signIn } from './helpers';

/*
 * Fase 2 — Parte 5: lo que ve cada rol en la biblioteca (Documento 04 §5 y §8).
 * Supervisor: consulta, marca favoritos y compara; no modifica, no propone ni solicita.
 * Asesora de ventas: no ve la biblioteca ni sus archivos.
 */
const SHOTS = process.env.CAPTURE_DIR;
const SUPER = { name: 'Sara Méndez', user: 'sara.e2e', email: 'sara.e2e@test.local', password: 'clave-sara-2026', role: 'SUPERVISOR' };
const VENTAS = { name: 'Vera Ruiz', user: 'vera.e2e', email: 'vera.e2e@test.local', password: 'clave-vera-2026', role: 'SALES_ADVISOR' };

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

test.describe.serial('Fase 2 — biblioteca según el rol', () => {
  test('preparación: un supervisor y una asesora de ventas aprobados', async ({ page }) => {
    const csrf = { 'x-modulares-csrf': '1' };
    for (const p of [SUPER, VENTAS]) {
      const r = await page.request.post('/api/auth/register', {
        headers: csrf,
        data: { companySlug: 'demo', fullName: p.name, username: p.user, email: p.email, password: p.password },
      });
      expect(r.status()).toBe(201);
      const token = (await lastMail(p.email)).match(/token=([\w-]+)/)![1];
      expect((await page.request.post('/api/auth/verify-email', { headers: csrf, data: { token } })).ok()).toBe(true);
    }
    await signIn(page, ADMIN_A.user, ADMIN_A.email, E2E_ADMIN_PASSWORD);
    const pending = await (await page.request.get('/api/admin/memberships?status=PENDING')).json();
    for (const p of [SUPER, VENTAS]) {
      const m = pending.find((x: { user: { username: string } }) => x.user.username === p.user);
      expect((await page.request.post(`/api/admin/memberships/${m.id}/approve`, { headers: csrf, data: { role: p.role } })).status()).toBe(204);
    }
  });

  test('el supervisor consulta, marca favoritos y compara, pero no modifica', async ({ page }) => {
    await signIn(page, SUPER.user, SUPER.email, SUPER.password);
    await page.getByRole('link', { name: 'Biblioteca' }).click();
    await expect(page.getByRole('link', { name: 'PAT-0001' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Nuevo componente' })).toHaveCount(0);
    const tabs = page.getByRole('navigation', { name: 'Biblioteca' });
    await expect(tabs.getByRole('link', { name: 'Familias' })).toBeVisible();
    await expect(tabs.getByRole('link', { name: 'Solicitudes' })).toHaveCount(0);
    await expect(tabs.getByRole('link', { name: 'Propuestas' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /No encuentras un componente/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Añadir a mis favoritos: Repisa de ejemplo (DEMO)' }).click();
    await expect(page.getByRole('button', { name: 'Quitar de mis favoritos: Repisa de ejemplo (DEMO)' })).toBeVisible();

    await page.getByRole('link', { name: 'PAT-0001' }).click();
    await expect(page.getByRole('heading', { name: /Pata de ejemplo/ })).toBeVisible();
    await expect(page.getByText('Recepciones')).toBeVisible();
    // Ve la compatibilidad pero no puede cambiarla; tampoco editar ni subir archivos.
    await expect(page.getByRole('button', { name: 'Marcar como compatible' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Subir' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Añadir al comparador' })).toBeVisible();
    await shot(page, '19-ficha-supervisor');

    await page.goto('/app/biblioteca/familias');
    await expect(page.getByRole('button', { name: 'Nueva familia' })).toHaveCount(0);
    await page.goto('/app/biblioteca/solicitudes');
    await expect(page.getByText('No tienes permiso para esta acción.')).toBeVisible();
  });

  test('la asesora de ventas no ve la biblioteca', async ({ page }) => {
    await signIn(page, VENTAS.user, VENTAS.email, VENTAS.password);
    await expect(page.getByRole('link', { name: 'Biblioteca' })).toHaveCount(0);
    await page.goto('/app/biblioteca');
    await expect(page.getByText('No tienes permiso para esta acción.')).toBeVisible();
    expect((await page.request.get('/api/catalog/components')).status()).toBe(403);
    await shot(page, '20-asesora-sin-biblioteca');
  });
});
