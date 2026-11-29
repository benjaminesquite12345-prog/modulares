'use client';
import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ComponentRequestView } from '@modulares/contracts';
import { Alert, Card } from '@/components/ui';
import { ComponentForm } from '@/components/component-form';
import { useSession } from '@/components/session';
import { api, ApiError } from '@/lib/api';
import { errorMessage, useI18n } from '@/i18n';

/** El administrador completa los datos de una solicitud y, al guardar, crea el componente oficial. */
export default function ApproveRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const { d } = useI18n();
  const router = useRouter();
  const [r, setR] = useState<ComponentRequestView | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<ComponentRequestView[]>('/catalog/component-requests?status=PENDING')
      .then((list) => setR(list.find((x) => x.id === id) ?? null))
      .catch((e) => setError(errorMessage(d, e instanceof ApiError ? e.code : undefined)));
  }, [id, d]);
  if (!can('catalog.manage')) return <Alert>{d.errors.FORBIDDEN}</Alert>;
  if (error) return <Alert>{error}</Alert>;
  if (r === undefined) return <Card className="p-6 text-sm text-slate-500">{d.common.loading}</Card>;
  if (r === null) return <Alert>{d.errors.REQUEST_ALREADY_REVIEWED}</Alert>;
  return (
    <div className="space-y-4">
      <Card className="space-y-1 p-4 text-sm">
        <p><span className="font-medium">{d.catalog.requestedBy}:</span> {r.requestedBy.fullName}</p>
        {r.description && <p className="text-slate-600">{r.description}</p>}
      </Card>
      <ComponentForm request={r} onSaved={(c) => router.push(`/app/biblioteca/componentes/${c.id}`)} onCancel={() => router.push('/app/biblioteca/solicitudes')} />
    </div>
  );
}
