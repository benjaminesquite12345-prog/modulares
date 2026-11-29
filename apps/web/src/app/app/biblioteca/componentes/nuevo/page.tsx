'use client';
import { useRouter } from 'next/navigation';
import { Alert } from '@/components/ui';
import { ComponentForm } from '@/components/component-form';
import { useSession } from '@/components/session';
import { useI18n } from '@/i18n';

export default function NewComponentPage() {
  const { can } = useSession();
  const { d } = useI18n();
  const router = useRouter();
  if (!can('catalog.manage')) return <Alert>{d.errors.FORBIDDEN}</Alert>;
  return (
    <ComponentForm
      onSaved={(c) => router.push(`/app/biblioteca/componentes/${c.id}`)}
      onCancel={() => router.push('/app/biblioteca')}
    />
  );
}
