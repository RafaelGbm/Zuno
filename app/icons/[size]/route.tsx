import { ImageResponse } from 'next/og';
import { BrandIcon } from '@/lib/brand-icon';

const SIZES = {
  '192': { size: 192, padding: 0 },
  '512': { size: 512, padding: 0 },
  // Ícone "maskable": o Android recorta as bordas, então o símbolo fica na zona segura central.
  maskable: { size: 512, padding: 96 },
} as const;

export function generateStaticParams() {
  return Object.keys(SIZES).map((size) => ({ size }));
}

export async function GET(_request: Request, context: { params: Promise<{ size: string }> }) {
  const { size } = await context.params;
  const config = SIZES[size as keyof typeof SIZES];
  if (!config) return new Response('Ícone não encontrado', { status: 404 });
  return new ImageResponse(<BrandIcon size={config.size} padding={config.padding} />, {
    width: config.size,
    height: config.size,
  });
}
