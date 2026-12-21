/** Marca do Zuno para os ícones gerados (ImageResponse): "Z" escuro sobre o verde-água. */
export function BrandIcon({ size, padding = 0 }: { size: number; padding?: number }) {
  const inner = size - padding * 2;
  return (
    <div
      style={{
        width: size,
        height: size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#0b0b0f',
      }}
    >
      <div
        style={{
          width: inner,
          height: inner,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#2dd4bf',
          borderRadius: padding > 0 ? inner * 0.5 : inner * 0.22,
          color: '#0b0b0f',
          fontSize: inner * 0.6,
          fontWeight: 800,
          lineHeight: 1,
        }}
      >
        Z
      </div>
    </div>
  );
}
