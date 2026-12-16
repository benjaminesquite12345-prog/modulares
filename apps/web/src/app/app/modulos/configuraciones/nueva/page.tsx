'use client';
import { useRouter } from 'next/navigation';
import { Alert } from '@/components/ui';
import { ConfigurationForm } from '@/components/configuration-form';
import { useSession } from '@/components/session';
import { useI18n } from '@/i18n';

/** El administrador crea una configuración oficial; el diseñador, un borrador o una prueba. */
export default function Page() {
  const { can } = useSession();
  const { d } = useI18n();
  const router = useRouter();
  const manage = can('modules.manage');
  if (!manage && !can('modules.design')) return <Alert>{d.errors.FORBIDDEN}</Alert>;
  return (
    <ConfigurationForm
      mode={manage ? 'create' : 'new-draft'}
      onSaved={(c) => router.push(`/app/modulos/configuraciones/${c.id}`)}
      onCancel={() => router.push('/app/modulos/configuraciones')}
    />
  );
}
