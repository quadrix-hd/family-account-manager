// TODO(frontend-agent-1): port the v1 app shell (src/components/app-shell.tsx: sidebar, mobile drawer,
// search, vault indicator, language + theme switcher, system notices) and wrap the VaultProvider here.
export function AppLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh">{children}</div>;
}
