'use client';

import { cn } from 'cn';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense } from 'react';

const LINKS = [
  { href: '/', label: 'Início' },
  { href: '/historico', label: 'Histórico' },
  { href: '/plano', label: 'Plano' },
];

/**
 * Links do menu. O caminho atual só existe em tempo de execução nas rotas dinâmicas
 * (ex.: /historico/2027-03), então a marcação do link ativo entra sob Suspense; antes
 * disso, os links aparecem sem destaque.
 */
export function NavLinks() {
  return (
    <Suspense fallback={<LinkList pathname={null} />}>
      <ActiveNavLinks />
    </Suspense>
  );
}

function ActiveNavLinks() {
  return <LinkList pathname={usePathname()} />;
}

function LinkList({ pathname }: { pathname: string | null }) {
  return (
    <>
      {LINKS.map((link) => {
        const active = pathname !== null && (link.href === '/' ? pathname === '/' : pathname.startsWith(link.href));
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'rounded-lg px-3 py-2 text-sm transition-colors',
              active ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </>
  );
}
