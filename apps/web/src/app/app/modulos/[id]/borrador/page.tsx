'use client';
import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ModuleDetail } from '@modulares/contracts';
import { Alert, Card } from '@/components/ui';
import { ModuleForm } from '@/components/module-form';
import { useSession } from '@/components/session';
import { api, ApiError } from '@/lib/api';
import { errorMessage, useI18n } from '@/i18n';

/** Ajuste de un borrador privado: solo su autor y mientras no esté enviado. */
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can, me } = useSession();
  const { d } = useI18n();
  const router = useRouter();
  const [m, setM] = useState<ModuleDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<ModuleDetail>(`/modules/${id}`).then(setM).catch((e) => setError(errorMessage(d, e instanceof ApiError ? e.code : undefined)));
  }, [id, d]);
  if (!can('modules.design')) return <Alert>{d.errors.FORBIDDEN}</Alert>;
  if (error) return <Alert>{error}</Alert>;
  if (!m) return <Card className="p-6 text-sm text-slate-500">{d.common.loading}</Card>;
  if (m.publicationStatus !== 'PRIVATE' || m.createdBy.id !== me.user.id) return <Alert>{d.errors.INVALID_STATE}</Alert>;
  const back = () => router.push(`/app/modulos/${id}`);
  return <ModuleForm mode="draft" initial={m} onSaved={back} onCancel={back} />;
}
