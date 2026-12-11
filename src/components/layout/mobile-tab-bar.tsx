"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { MOBILE_TABS as TABS } from "./nav-config";


/** Barra a capsula in vetro, sospesa sopra l'area sicura dell'iPhone (come su iOS). */
export function MobileTabBar() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Navigazione rapida"
      className="glass-strong fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] z-30 rounded-full p-1 lg:hidden"
    >
      <ul className="grid grid-cols-5">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium transition-all",
                  active
                    ? "bg-white/80 text-foreground shadow-[inset_0_1px_0_var(--glass-highlight),0_4px_12px_-6px_oklch(0_0_0/25%)] dark:bg-white/12"
                    : "text-muted-foreground active:scale-95",
                )}
              >
                <Icon className="size-5" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
