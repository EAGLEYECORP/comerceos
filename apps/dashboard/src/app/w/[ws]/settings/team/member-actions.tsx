'use client';

import { INVITABLE_ROLES, SYSTEM_ROLES } from '@commerceos/auth';
import { Button, Select } from '@commerceos/ui';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { toast } from 'sonner';
import { changeRole, removeMember, revokeInvitation } from './actions';

export function RoleSelect({ ws, userId, roleKey, name }: { ws: string; userId: string; roleKey: string; name: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Select
      aria-label={`Role for ${name}`}
      defaultValue={roleKey}
      disabled={pending}
      className="h-8 w-32 text-[13px]"
      onChange={(e) => {
        const role = e.target.value;
        start(async () => {
          const res = await changeRole(ws, userId, role);
          if (res.error) toast.error(res.error);
          else {
            toast.success(`${name} is now ${SYSTEM_ROLES[role as keyof typeof SYSTEM_ROLES].name}`);
            router.refresh();
          }
        });
      }}
    >
      {INVITABLE_ROLES.map((r) => <option key={r} value={r}>{SYSTEM_ROLES[r].name}</option>)}
    </Select>
  );
}

export function RemoveMemberButton({ ws, userId, name, self }: { ws: string; userId: string; name: string; self: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      size="sm"
      loading={pending}
      className="text-danger hover:bg-danger-subtle"
      onClick={() => {
        const question = self ? 'Leave this workspace? You’ll lose access until someone invites you again.' : `Remove ${name} from this workspace?`;
        if (!window.confirm(question)) return;
        start(async () => {
          const res = await removeMember(ws, userId);
          if (res?.error) toast.error(res.error);
          else {
            toast.success(`${name} was removed`);
            router.refresh();
          }
        });
      }}
    >
      {self ? 'Leave' : 'Remove'}
    </Button>
  );
}

export function RevokeInviteButton({ ws, id, email }: { ws: string; id: string; email: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      size="sm"
      loading={pending}
      onClick={() =>
        start(async () => {
          const res = await revokeInvitation(ws, id);
          if (res.error) toast.error(res.error);
          else {
            toast.success(`Invitation for ${email} revoked`);
            router.refresh();
          }
        })
      }
    >
      Revoke
    </Button>
  );
}
