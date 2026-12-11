import { Suspense } from "react";
import { GlobalSearch } from "./global-search";
import { MobileNav } from "./mobile-nav";
import { MobileTabBar } from "./mobile-tab-bar";
import { SidebarNav } from "./sidebar-nav";
import { UserMenu } from "./user-menu";

export function AppShell({
  user,
  children,
}: {
  user: { name: string; email: string };
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-svh">
      {/* Barra laterale in vetro, sospesa sopra lo sfondo (desktop). */}
      <aside className="glass fixed top-3 bottom-3 left-3 z-30 hidden w-60 rounded-[28px] lg:block">
        <SidebarNav />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col lg:pl-[16.5rem]">
        <header className="glass-strong sticky top-0 z-20 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-2 border-x-0 border-t-0 px-4 pt-[env(safe-area-inset-top)] lg:top-3 lg:mx-3 lg:mt-3 lg:h-14 lg:rounded-full lg:border-x lg:border-t lg:pt-0">
          <MobileNav />
          <Suspense>
            <GlobalSearch />
          </Suspense>
          <div className="flex-1" />
          <UserMenu name={user.name} email={user.email} />
        </header>
        {/* Su smartphone lascia spazio alla barra in basso, sospesa sopra l'area sicura dell'iPhone. */}
        <main className="flex-1 p-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:p-6 md:pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:px-6 lg:pt-6 lg:pb-8">{children}</main>
      </div>
      <MobileTabBar />
    </div>
  );
}
