import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { NavLinks } from '@/components/nav-links';
import { signOut } from '@/lib/actions/auth';

/**
 * Shell das telas logadas (só navegação, sem dados). A autenticação é exigida no
 * proxy e de novo em cada página/action (getCurrentPlan → requireUser).
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-12 sm:px-6">
      <nav className="mb-6 flex items-center justify-between gap-3" aria-label="Principal">
        <Link href="/" className="flex items-center gap-2 text-sm font-semibold">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
            Z
          </span>
          Zuno
        </Link>
        <div className="flex items-center gap-1">
          <NavLinks />
          <form action={signOut}>
            <Button type="submit" variant="ghost" size="icon" aria-label="Sair" className="text-muted-foreground">
              <LogOut aria-hidden />
            </Button>
          </form>
        </div>
      </nav>
      {children}
    </div>
  );
}
