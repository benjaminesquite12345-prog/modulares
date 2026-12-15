'use client';
import { useRouter } from 'next/navigation';
import { Alert } from '@/components/ui';
import { ModuleForm } from '@/components/module-form';
import { useSession } from '@/components/session';
import { useI18n } from '@/i18n';

export default function NewModulePage() {
  const { can } = useSession();
  const { d } = useI18n();
  const router = useRouter();
  if (!can('modules.manage')) return <Alert>{d.errors.FORBIDDEN}</Alert>;
  return <ModuleForm mode="create" onSaved={(m) => router.push(`/app/modulos/${m.id}`)} onCancel={() => router.push('/app/modulos')} />;
}
