'use client';
import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ComponentDetail } from '@modulares/contracts';
import { Alert, Card } from '@/components/ui';
import { ComponentForm } from '@/components/component-form';
import { useSession } from '@/components/session';
import { api, ApiError } from '@/lib/api';
import { errorMessage, useI18n } from '@/i18n';

export default function EditComponentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const { d } = useI18n();
  const router = useRouter();
  const [c, setC] = useState<ComponentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<ComponentDetail>(`/catalog/components/${id}`).then(setC).catch((e) => setError(errorMessage(d, e instanceof ApiError ? e.code : undefined)));
  }, [id, d]);
  if (!can('catalog.manage')) return <Alert>{d.errors.FORBIDDEN}</Alert>;
  if (error) return <Alert>{error}</Alert>;
  if (!c) return <Card className="p-6 text-sm text-slate-500">{d.common.loading}</Card>;
  const back = () => router.push(`/app/biblioteca/componentes/${id}`);
  return <ComponentForm initial={c} onSaved={back} onCancel={back} />;
}
