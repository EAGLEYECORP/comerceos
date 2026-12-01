import { CommandMenuProvider } from '@/components/shell/command-menu';
import { MobileNav } from '@/components/shell/mobile-nav';
import { Sidebar } from '@/components/shell/sidebar';
import { Topbar } from '@/components/shell/topbar';
import { WorkspaceProvider } from '@/components/shell/workspace-provider';
import { requireUser } from '@/lib/session';
import { getMyWorkspaces, getWorkspace } from '@/lib/workspace';

/*
 * No loading.tsx at this level, on purpose: with a route-level loading boundary here, Next 15.5
 * intermittently left server-action transitions pending forever (redirects and revalidations
 * never applied; the form stayed busy). Reproduced in e2e at 15–30% of actions; 0 of 45 without
 * the boundary. Use <Suspense> inside individual pages for slow sections instead.
 */
export default async function WorkspaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const user = await requireUser(`/w/${ws}`);
  const [workspace, workspaces] = await Promise.all([getWorkspace(ws), getMyWorkspaces()]);
  const meta = user.user_metadata as { full_name?: string; name?: string; avatar_url?: string };

  return (
    <WorkspaceProvider
      value={{
        workspace: {
          id: workspace.id,
          name: workspace.name,
          slug: workspace.slug,
          role: workspace.role,
          permissions: workspace.permissions,
          aiCredits: workspace.aiCredits,
          plan: workspace.plan,
        },
        user: { email: user.email ?? '', name: meta.full_name ?? meta.name ?? '', avatarUrl: meta.avatar_url ?? null },
        workspaces: workspaces.map((w) => ({ name: w.name, slug: w.slug, role_name: w.role_name })),
      }}
    >
      <CommandMenuProvider>
        <div className="flex min-h-dvh">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <Topbar />
            <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 md:px-8 md:py-8 md:pb-8">{children}</main>
          </div>
        </div>
        <MobileNav />
      </CommandMenuProvider>
    </WorkspaceProvider>
  );
}
