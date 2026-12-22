'use client';

import { BellOff, BellRing, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useEffect, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { subscribePush, unsubscribePush, updateReminderSettings } from '@/lib/actions/reminders';
import { pluralize } from '@/lib/format';

/** Estado deste aparelho para notificações. */
type DeviceState =
  | { kind: 'checking' }
  | { kind: 'unsupported'; reason: string }
  | { kind: 'denied' }
  | { kind: 'off' }
  | { kind: 'on'; endpoint: string };

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';

/** A chave VAPID vem em base64 de URL; o navegador quer os bytes. */
function keyToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function unsupportedReason(): string | null {
  if (!('serviceWorker' in navigator) || !('Notification' in window)) return 'Este navegador não mostra notificações.';
  if (!('PushManager' in window)) {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    return ios
      ? 'No iPhone, as notificações só funcionam com o Zuno instalado: Compartilhar → Adicionar à Tela de Início, e abra por lá.'
      : 'Este navegador não recebe notificações.';
  }
  return null;
}

/** O service worker só é registrado sozinho em produção; aqui garante que ele exista. */
async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (!existing) await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
  return navigator.serviceWorker.ready;
}

export function RemindersPanel({
  payday,
  remindPayday,
  remindClose,
  devices,
}: {
  payday: number | null;
  remindPayday: boolean;
  remindClose: boolean;
  devices: number;
}) {
  const [device, setDevice] = useState<DeviceState>({ kind: 'checking' });
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [settings, setSettings] = useState({ remindPayday, remindClose });

  useEffect(() => {
    let active = true;
    const check = async (): Promise<DeviceState> => {
      const reason = unsupportedReason();
      if (reason) return { kind: 'unsupported', reason };
      if (Notification.permission === 'denied') return { kind: 'denied' };
      const existing = await navigator.serviceWorker.getRegistration('/');
      const subscription = await existing?.pushManager.getSubscription();
      return subscription ? { kind: 'on', endpoint: subscription.endpoint } : { kind: 'off' };
    };
    check()
      .then((state) => active && setDevice(state))
      .catch(() => active && setDevice({ kind: 'off' }));
    return () => {
      active = false;
    };
  }, []);

  if (!VAPID_PUBLIC_KEY) {
    return (
      <p className="text-sm text-muted-foreground">
        Notificações desligadas: falta configurar as chaves VAPID no servidor (veja o .env.example).
      </p>
    );
  }

  const turnOn = () => {
    setError(null);
    startTransition(async () => {
      try {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setDevice(permission === 'denied' ? { kind: 'denied' } : { kind: 'off' });
          return;
        }
        const sw = await registration();
        const subscription =
          (await sw.pushManager.getSubscription()) ??
          (await sw.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(VAPID_PUBLIC_KEY) }));
        const result = await subscribePush(subscription.toJSON(), navigator.userAgent);
        if (!result.ok) {
          await subscription.unsubscribe();
          setError(result.error);
          return;
        }
        setDevice({ kind: 'on', endpoint: subscription.endpoint });
        await sw.showNotification('Notificações ligadas', {
          body: 'É assim que os lembretes do Zuno vão aparecer.',
          icon: '/icons/192',
          tag: 'zuno-teste',
        });
      } catch {
        setError('Não consegui ligar as notificações neste aparelho. Tente de novo.');
      }
    });
  };

  const turnOff = (endpoint: string) => {
    setError(null);
    startTransition(async () => {
      try {
        const sw = await navigator.serviceWorker.getRegistration('/');
        await (await sw?.pushManager.getSubscription())?.unsubscribe();
        const result = await unsubscribePush(endpoint);
        if (!result.ok) setError(result.error);
        setDevice({ kind: 'off' });
      } catch {
        setError('Não consegui desligar agora. Tente de novo.');
      }
    });
  };

  const toggle = (patch: Partial<typeof settings>) => {
    const next = { ...settings, ...patch };
    const previous = settings;
    setSettings(next);
    setError(null);
    startTransition(async () => {
      const result = await updateReminderSettings(next);
      if (!result.ok) {
        setSettings(previous);
        setError(result.error);
      }
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <DeviceRow device={device} isPending={isPending} onTurnOn={turnOn} onTurnOff={turnOff} />

      <div className="flex flex-col gap-3 border-t border-border pt-4">
        <label className="flex cursor-pointer items-start gap-2.5 text-sm">
          <Checkbox
            checked={settings.remindPayday}
            onCheckedChange={(checked) => toggle({ remindPayday: checked === true })}
            disabled={isPending}
            className="mt-0.5"
          />
          <span className="flex flex-col gap-0.5">
            <span>Dia do salário</span>
            <span className="text-xs text-muted-foreground">
              {payday === null
                ? 'Informe o dia do salário em Ajustes para receber este lembrete.'
                : `Dia ${payday}, se o Recebi ainda não foi tocado.`}
            </span>
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-2.5 text-sm">
          <Checkbox
            checked={settings.remindClose}
            onCheckedChange={(checked) => toggle({ remindClose: checked === true })}
            disabled={isPending}
            className="mt-0.5"
          />
          <span className="flex flex-col gap-0.5">
            <span>Fechar o mês</span>
            <span className="text-xs text-muted-foreground">
              Na véspera da virada, se ainda houver item pendente ou gasto acompanhado sem valor.
            </span>
          </span>
        </label>
      </div>

      <p className="text-xs text-muted-foreground tabular-nums">
        {devices === 0
          ? 'Nenhum aparelho recebe lembretes ainda.'
          : `${devices} ${pluralize(devices, 'aparelho recebe', 'aparelhos recebem')} os lembretes.`}
      </p>

      {error && (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-destructive">
          <TriangleAlert className="size-4" aria-hidden />
          {error}
        </p>
      )}
    </div>
  );
}

function DeviceRow({
  device,
  isPending,
  onTurnOn,
  onTurnOff,
}: {
  device: DeviceState;
  isPending: boolean;
  onTurnOn: () => void;
  onTurnOff: (endpoint: string) => void;
}) {
  switch (device.kind) {
    case 'checking':
      return <p className="text-sm text-muted-foreground">Verificando este aparelho…</p>;
    case 'unsupported':
      return <p className="text-sm text-muted-foreground">{device.reason}</p>;
    case 'denied':
      return (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <BellOff className="mt-0.5 size-4 shrink-0" aria-hidden />
          As notificações estão bloqueadas para o Zuno neste navegador. Libere nas configurações do site e volte aqui.
        </p>
      );
    case 'off':
      return (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-muted-foreground">Este aparelho não recebe lembretes.</p>
          <Button type="button" onClick={onTurnOn} disabled={isPending}>
            {isPending ? <LoaderCircle className="animate-spin" aria-hidden /> : <BellRing aria-hidden />}
            Ligar notificações aqui
          </Button>
        </div>
      );
    case 'on':
      return (
        <div className="flex flex-col items-start gap-2">
          <p className="flex items-center gap-2 text-sm">
            <BellRing className="size-4 text-primary" aria-hidden />
            Este aparelho recebe os lembretes.
          </p>
          <Button type="button" variant="outline" onClick={() => onTurnOff(device.endpoint)} disabled={isPending}>
            {isPending && <LoaderCircle className="animate-spin" aria-hidden />}
            Desligar neste aparelho
          </Button>
        </div>
      );
  }
}
