'use client';

import { Button, FormMessage } from '@commerceos/ui';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect } from 'react';
import { toast } from 'sonner';
import type { ActionState } from '@/lib/errors';

/** Wraps a settings form: inline errors, a toast on success, disabled for read-only roles. */
export function SettingsForm({
  action,
  ws,
  canEdit,
  children,
}: {
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
  ws: string;
  canEdit: boolean;
  children: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const router = useRouter();
  useEffect(() => {
    if (!state.ok || !state.message) return;
    toast.success(state.message);
    router.refresh(); // e.g. the workspace name in the sidebar
  }, [state, router]);
  return (
    <form action={formAction} className="grid gap-5">
      <input type="hidden" name="ws" value={ws} />
      {state.error && <FormMessage>{state.error}</FormMessage>}
      {state.ok && state.message && !pending && <FormMessage tone="success">{state.message}</FormMessage>}
      <fieldset disabled={!canEdit} className="grid gap-5">{children}</fieldset>
      {canEdit ? <Button type="submit" loading={pending} className="justify-self-start">Save</Button> : <p className="text-[13px] text-muted-foreground">Only admins can change these settings.</p>}
    </form>
  );
}
