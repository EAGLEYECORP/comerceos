'use client';

import { Button, FormMessage } from '@commerceos/ui';
import { useActionState } from 'react';
import type { ActionState } from '@/lib/errors';
import { acceptInvitation } from './actions';

export function AcceptForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(acceptInvitation, {});
  return (
    <form action={action} className="grid gap-3">
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <input type="hidden" name="token" value={token} />
      <Button type="submit" size="lg" loading={pending} className="w-full">Accept invitation</Button>
    </form>
  );
}
