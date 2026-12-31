import { lazy, Suspense, useEffect } from "react";
import { createBrowserRouter, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { apiEvents } from "@/lib/api";
import { useSession } from "@/lib/session";
import { DataProvider } from "@/lib/data";
import { AppLayout } from "@/components/app-layout";

const page = (load: () => Promise<{ default: React.ComponentType }>) => {
  const C = lazy(load);
  return (
    <Suspense fallback={<div className="p-8" />}>
      <C />
    </Suspense>
  );
};

/** Wires API 401/setup events to navigation. */
function ApiNavigation() {
  const navigate = useNavigate();
  const loc = useLocation();
  const { setUser } = useSession();
  useEffect(() => {
    apiEvents.onUnauthorized = () => {
      setUser(null);
      if (!loc.pathname.startsWith("/login") && !loc.pathname.startsWith("/s/"))
        navigate(`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`, { replace: true });
    };
    apiEvents.onSetupRequired = () => navigate("/setup", { replace: true });
  }, [navigate, loc, setUser]);
  return <Outlet />;
}

/** Protected area: requires completed setup and a logged-in user. */
function RequireAuth() {
  const { config, user, loading } = useSession();
  const loc = useLocation();
  if (loading) return null;
  if (config?.setupRequired) return <Navigate to="/setup" replace />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return (
    <DataProvider>
      <AppLayout>
        <Outlet />
      </AppLayout>
    </DataProvider>
  );
}

export const router = createBrowserRouter([
  {
    element: <ApiNavigation />,
    children: [
      { path: "/setup", element: page(() => import("@/pages/setup")) },
      { path: "/login", element: page(() => import("@/pages/login")) },
      { path: "/s/:slug", element: page(() => import("@/pages/public-share")) },
      {
        element: <RequireAuth />,
        children: [
          { path: "/", element: page(() => import("@/pages/dashboard")) },
          { path: "/accounts", element: page(() => import("@/pages/accounts")) },
          { path: "/accounts/new", element: page(() => import("@/pages/account-new")) },
          { path: "/accounts/:id", element: page(() => import("@/pages/account-detail")) },
          { path: "/accounts/:id/edit", element: page(() => import("@/pages/account-edit")) },
          { path: "/incomplete", element: page(() => import("@/pages/incomplete")) },
          { path: "/people", element: page(() => import("@/pages/people")) },
          { path: "/people/:id", element: page(() => import("@/pages/person-detail")) },
          { path: "/categories", element: page(() => import("@/pages/categories")) },
          { path: "/providers", element: page(() => import("@/pages/providers")) },
          { path: "/shares", element: page(() => import("@/pages/shares")) },
          { path: "/import", element: page(() => import("@/pages/import")) },
          { path: "/settings", element: page(() => import("@/pages/settings")) },
          { path: "*", element: page(() => import("@/pages/not-found")) },
        ],
      },
    ],
  },
]);
