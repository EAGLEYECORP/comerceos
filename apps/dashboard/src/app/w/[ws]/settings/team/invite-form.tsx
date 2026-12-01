'use client';

import { INVITABLE_ROLES, SYSTEM_ROLES } from '@commerceos/auth';
import { Button, FormMessage, Input, Label, Select } from '@commerceos/ui';
import { Check, Copy } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useRef, useState } from 'react';
import type { ActionState } from '@/lib/errors';
import { inviteMember } from './actions';

export function InviteForm({ ws }: { ws: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(inviteMember, {});
  const formRef = useRef<HTMLFormElement>(null);
  const [role, setRole] = useState<string>('staff');
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const copied = !!state.inviteUrl && copiedUrl === state.inviteUrl;

  const router = useRouter();
  useEffect(() => {
    if (!state.ok) return;
    formRef.current?.reset();
    router.refresh(); // show the new pending invitation
  }, [state, router]);

  return (
    <div className="grid gap-3">
      <form ref={formRef} action={action} className="grid gap-3 sm:grid-cols-[1fr_160px_auto] sm:items-end">
        <input type="hidden" name="ws" value={ws} />
        <div className="grid gap-1.5">
          <Label htmlFor="invite-email">Email address</Label>
          <Input id="invite-email" name="email" type="email" placeholder="teammate@company.com" required />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="invite-role">Role</Label>
          <Select id="invite-role" name="role" value={role} onChange={(e) => setRole(e.target.value)}>
            {INVITABLE_ROLES.map((r) => <option key={r} value={r}>{SYSTEM_ROLES[r].name}</option>)}
          </Select>
        </div>
        <Button type="submit" loading={pending}>Send invite</Button>
      </form>
      <p className="text-[13px] text-muted-foreground">{SYSTEM_ROLES[role as keyof typeof SYSTEM_ROLES]?.description}</p>
      {state.error && <FormMessage>{state.error}</FormMessage>}
      {state.ok && state.message && (
        <FormMessage tone="success">
          <span className="block">{state.message}</span>
          {state.inviteUrl && (
            <span className="mt-2 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded bg-background/70 px-2 py-1 font-mono text-xs text-foreground">{state.inviteUrl}</code>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  const url = state.inviteUrl!;
                  navigator.clipboard?.writeText(url).then(
                    () => setCopiedUrl(url),
                    () => window.prompt('Copy the invitation link:', url),
                  );
                }}
              >
                {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy link'}
              </Button>
            </span>
          )}
        </FormMessage>
      )}
    </div>
  );
}
