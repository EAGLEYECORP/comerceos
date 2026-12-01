import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/session';
import { getMyWorkspaces } from '@/lib/workspace';

/** Entry point: send the user to their first workspace, or to onboarding. */
export default async function Home() {
  await requireUser();
  const workspaces = await getMyWorkspaces();
  redirect(workspaces[0] ? `/w/${workspaces[0].slug}` : '/onboarding');
}
