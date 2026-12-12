import { SIGN, SIGN_SMALL, SIGN_SMALL_BELOW, signParts, TILE_RADIUS } from "@app/core";

/**
 * The J in its road-sign frame (packages/core/src/mark.ts), drawn as the
 * app draws it: on an amber tile with tarmac ink, or just the frame in the
 * colour of the words around it. Below 48px it uses the heavier small master.
 */
export function Sign({ size, ink = "currentColor", tile = false }: { size: number; ink?: string; tile?: boolean }) {
  const { frame, j } = signParts(size < SIGN_SMALL_BELOW ? SIGN_SMALL : SIGN);
  // Without a tile, crop to the frame so the sign lines up with the words beside it.
  const from = tile ? 0 : frame.x - frame.stroke / 2 - 12;
  const box = 512 - 2 * from;
  return (
    <svg className="mark" width={size} height={size} viewBox={`${from} ${from} ${box} ${box}`} aria-hidden="true">
      {tile ? <rect width="512" height="512" rx={TILE_RADIUS} fill="var(--amber)" /> : null}
      <rect x={frame.x} y={frame.y} width={frame.size} height={frame.size} rx={frame.radius} fill="none" stroke={ink} strokeWidth={frame.stroke} />
      <path d={j.d} transform={j.transform} fill="none" stroke={ink} strokeWidth={j.stroke} strokeLinejoin="round" />
    </svg>
  );
}
