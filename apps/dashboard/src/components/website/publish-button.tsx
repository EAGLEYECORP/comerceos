'use client';

import { Button } from '@commerceos/ui';
import { Rocket } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { toast } from 'sonner';
import { publishSite } from '@/app/w/[ws]/website/actions';

export function PublishButton({ ws, siteId, changes, storeUrl, beforePublish, size = 'md' }: { ws: string; siteId: string; changes: number; storeUrl: string; beforePublish?: () => Promise<boolean>; size?: 'sm' | 'md' }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      size={size}
      loading={pending}
      disabled={changes === 0}
      title={changes === 0 ? 'Everything is published' : undefined}
      onClick={() =>
        start(async () => {
          if (beforePublish && !(await beforePublish())) return;
          const res = await publishSite(ws, siteId);
          if (!res.ok) return void toast.error(res.error);
          toast.success('Your store is live', { action: { label: 'View store', onClick: () => window.open(storeUrl, '_blank', 'noopener') } });
          router.refresh();
        })
      }
    >
      {!pending && <Rocket />} {changes === 0 ? 'Published' : 'Publish'}
    </Button>
  );
}
