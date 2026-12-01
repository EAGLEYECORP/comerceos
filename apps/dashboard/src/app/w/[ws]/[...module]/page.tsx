import { can } from '@commerceos/auth';
import { Badge, EmptyState, PageHeader } from '@commerceos/ui';
import { notFound } from 'next/navigation';
import { MODULES_BY_KEY } from '@/components/shell/nav';
import { getWorkspace } from '@/lib/workspace';

/** Placeholder for modules that ship in later sprints, so navigation is complete from day one. */
export default async function ModulePlaceholder({ params }: { params: Promise<{ ws: string; module: string[] }> }) {
  const { ws, module } = await params;
  const item = module.length === 1 ? MODULES_BY_KEY.get(module[0]!) : undefined;
  if (!item || !item.release) notFound();
  const workspace = await getWorkspace(ws);
  if (item.permission && !can(workspace.permissions, item.permission)) notFound();

  return (
    <>
      <PageHeader title={item.label} />
      <EmptyState
        icon={<item.icon />}
        title={`${item.label} is on the way`}
        description={item.description}
        action={<Badge tone="accent">Planned for {item.release}</Badge>}
      />
    </>
  );
}
