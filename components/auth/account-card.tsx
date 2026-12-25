import { CircleCheck, KeyRound, UserRound } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { requireUser } from '@/lib/auth';
import { DeleteAccount } from './delete-account';

/** Tela Plano: e-mail da conta, trocar senha e excluir a conta. */
export async function AccountCard({ passwordChanged }: { passwordChanged: boolean }) {
  const user = await requireUser();

  return (
    <Card id="conta" className="scroll-mt-6">
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="flex items-center gap-2 text-sm font-normal text-muted-foreground">
            <UserRound className="size-4 text-primary" aria-hidden />
            Sua conta
          </h2>
          <p className="truncate font-medium">{user.email}</p>
        </div>
        {passwordChanged && (
          <p role="status" className="flex items-start gap-2 text-sm">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            Senha alterada.
          </p>
        )}
        <Button asChild variant="outline" size="sm" className="self-start">
          <Link href="/nova-senha">
            <KeyRound aria-hidden />
            Trocar senha
          </Link>
        </Button>
        <div className="border-t border-border pt-4">
          <DeleteAccount />
        </div>
      </CardContent>
    </Card>
  );
}
