'use client';

import { Button } from '@commerceos/ui';
import { Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { toast } from 'sonner';
import { deleteSampleProducts } from '@/app/w/[ws]/website/actions';

export function DeleteSamplesButton({ ws, count }: { ws: string; count: number }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      size="sm"
      variant="ghost"
      loading={pending}
      onClick={() =>
        start(async () => {
          if (!window.confirm(`Delete ${count} sample ${count === 1 ? 'product' : 'products'}? Products you edited are kept.`)) return;
          const res = await deleteSampleProducts(ws);
          if (!res.ok) return void toast.error(res.error);
          toast.success(`Deleted ${res.deleted} sample ${res.deleted === 1 ? 'product' : 'products'}`);
          router.refresh();
        })
      }
    >
      {!pending && <Trash2 />} Delete samples
    </Button>
  );
}
