import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

/** Path of the dark modules, one 1×1 square each, with a quiet zone of `margin` modules. */
export const qrPath = (value: string, margin = 2) => {
  const qr = qrcode(0, 'M');
  qr.addData(value, 'Byte');
  qr.make();
  const count = qr.getModuleCount();
  let d = '';
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) d += `M${col + margin} ${row + margin}h1v1h-1z`;
    }
  }
  return { d, size: count + margin * 2 };
};

/** A crisp, scalable QR code drawn as an SVG (prints sharp at any size). */
export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const { d, size } = useMemo(() => qrPath(value), [value]);
  return (
    <svg className={className} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" data-qr-value={value}>
      <rect width={size} height={size} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

/** The address printed in a table's QR code: this site's own origin. */
export const tableUrl = (token: string, origin = window.location.origin) => `${origin}/t/${token}`;

/** Codes made on a temporary address stop working once that address is gone. */
export const isTemporaryOrigin = (hostname = window.location.hostname) =>
  /^(localhost|127\.|0\.0\.0\.0|\[::1\]|192\.168\.|10\.)/.test(hostname) || hostname.endsWith('.trycloudflare.com');
