import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth/dal";
import { safeRedirectPath } from "@/lib/auth/redirect";
import Image from "next/image";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Accesso" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  const nextPath = safeRedirectPath(Array.isArray(next) ? next[0] : next);
  if (await getCurrentSession()) redirect(nextPath);

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <Image
            src="/brand/logo-12district.png"
            alt=""
            width={640}
            height={644}
            priority
            className="mx-auto mb-5 h-auto w-36 dark:invert"
          />
          <h1 className="sr-only">12 District</h1>
          <p className="text-sm text-muted-foreground">Accedi per continuare</p>
        </div>
        <LoginForm next={nextPath} />
      </div>
    </main>
  );
}
