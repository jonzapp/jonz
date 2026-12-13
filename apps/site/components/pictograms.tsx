import type { EffortPicture, SignPicture } from "@app/core";
import type { ReactNode } from "react";

// The articles' road-sign pictures (Glyn's pick, 13 Dec 2026; docs/style/site.md),
// drawn like the figures on a road sign: solid ink with thick, round-ended
// limbs, on the amber plate. Each fits a 100 x 100 box; which article
// carries which is core's (articlePicture).

const LIMB = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** One housemate standing, its feet on y = 96, centred on x. */
function Standing({ x, scale = 1 }: { x: number; scale?: number }) {
  return (
    <g transform={`translate(${x} 96) scale(${scale}) translate(-50 -96)`}>
      <circle cx={50} cy={15} r={10} fill="currentColor" />
      <path d="M50 31 V60" {...LIMB} strokeWidth={14} />
      <path d="M50 35 L37 56 M50 35 L63 56" {...LIMB} strokeWidth={9} />
      <path d="M50 60 L41 92 M50 60 L59 92" {...LIMB} strokeWidth={10} />
    </g>
  );
}

/** Housemates side by side, as many as a chart is for. */
function People({ count }: { count: number }) {
  const scale = count <= 2 ? 0.95 : count === 3 ? 0.8 : count === 4 ? 0.68 : count === 5 ? 0.58 : 0.5;
  const step = 100 / count;
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <Standing key={i} x={step * i + step / 2} scale={scale} />
      ))}
    </>
  );
}

/** Someone taking the wheelie bin out to the kerb. */
function BinsOut() {
  return (
    <>
      <circle cx={34} cy={14} r={9} fill="currentColor" />
      <path d="M32 27 L26 56" {...LIMB} strokeWidth={13} />
      <path d="M31 32 L52 38 M31 32 L18 48" {...LIMB} strokeWidth={8} />
      <path d="M26 56 L38 90 M26 56 L13 86" {...LIMB} strokeWidth={9} />
      <rect x={50} y={30} width={40} height={8} rx={3} fill="currentColor" />
      <path d="M53 41 H87 L83 86 H57 Z" fill="currentColor" />
      <circle cx={60} cy={89} r={6} fill="currentColor" stroke="var(--amber)" strokeWidth={3} />
    </>
  );
}

/** Off with a suitcase. */
function Away() {
  return (
    <>
      <circle cx={62} cy={14} r={9} fill="currentColor" />
      <path d="M61 27 L58 57" {...LIMB} strokeWidth={13} />
      <path d="M60 32 L73 49 M60 32 L42 44" {...LIMB} strokeWidth={8} />
      <path d="M58 57 L70 89 M58 57 L48 88" {...LIMB} strokeWidth={9} />
      <path d="M42 44 L32 58" {...LIMB} strokeWidth={4} />
      <rect x={12} y={58} width={26} height={28} rx={4} fill="currentColor" />
      <circle cx={17} cy={91} r={3.5} fill="currentColor" />
      <circle cx={33} cy={91} r={3.5} fill="currentColor" />
    </>
  );
}

/** Level scales: fair. */
function Scales() {
  return (
    <>
      <circle cx={50} cy={13} r={6} fill="currentColor" />
      <path d="M50 18 V84 M16 26 H84" {...LIMB} strokeWidth={7} />
      <rect x={30} y={82} width={40} height={9} rx={4} fill="currentColor" />
      <path d="M20 26 L9 54 M20 26 L31 54 M80 26 L69 54 M80 26 L91 54" {...LIMB} strokeWidth={3.5} />
      <path d="M6 54 H34 Q30 66 20 66 Q10 66 6 54 Z M66 54 H94 Q90 66 80 66 Q70 66 66 54 Z" fill="currentColor" />
    </>
  );
}

/** A clipboard of ticked boxes. */
function Checklist() {
  return (
    <>
      <rect x={20} y={14} width={60} height={78} rx={7} {...LIMB} strokeWidth={7} />
      <rect x={36} y={7} width={28} height={14} rx={4} fill="currentColor" />
      {[34, 52, 70].map((y) => (
        <g key={y}>
          <rect x={30} y={y} width={13} height={13} rx={2} fill="currentColor" />
          <path d={`M33 ${y + 6.5} l3 3 l5 -6`} {...LIMB} stroke="var(--amber)" strokeWidth={2.5} />
          <path d={`M50 ${y + 6.5} H70`} {...LIMB} strokeWidth={5} />
        </g>
      ))}
    </>
  );
}

/** Someone on the sofa while the jobs wait. */
function Sofa() {
  return (
    <>
      <path d="M82 22 l4 -6 M88 30 h6 M76 18 v-7" {...LIMB} strokeWidth={4} />
      <circle cx={24} cy={46} r={9} fill="currentColor" />
      <path d="M33 52 L62 54 L74 46 L88 50" {...LIMB} strokeWidth={11} />
      <path d="M8 58 H92 V78 H8 Z" fill="currentColor" />
      <path d="M8 46 V82 M92 46 V82" {...LIMB} strokeWidth={8} />
      <path d="M16 78 V88 M84 78 V88" {...LIMB} strokeWidth={6} />
    </>
  );
}

/** A coin going into the jar. */
function Jar() {
  return (
    <>
      <circle cx={50} cy={12} r={9} fill="currentColor" />
      <circle cx={50} cy={12} r={4.5} fill="none" stroke="var(--amber)" strokeWidth={2.5} />
      <rect x={30} y={26} width={40} height={10} rx={3} fill="currentColor" />
      <path d="M43 31 H57" {...LIMB} stroke="var(--amber)" strokeWidth={3} />
      <path d="M33 38 H67 Q74 38 74 46 V82 Q74 90 66 90 H34 Q26 90 26 82 V46 Q26 38 33 38 Z" {...LIMB} strokeWidth={7} />
      <rect x={36} y={74} width={28} height={8} rx={4} fill="currentColor" />
      <rect x={38} y={63} width={24} height={8} rx={4} fill="currentColor" />
    </>
  );
}

/** A page of rules, signed. */
function Agreement() {
  return (
    <>
      <path d="M22 10 H58 L74 26 V90 H22 Z" {...LIMB} strokeWidth={7} />
      <path d="M58 10 V26 H74" {...LIMB} strokeWidth={5} />
      {[34, 46, 58].map((y) => (
        <path key={y} d={`M32 ${y} H64`} {...LIMB} strokeWidth={5} />
      ))}
      <path d="M31 77 q5 -9 9 0 t9 0 t8 -2" {...LIMB} strokeWidth={4} />
      <path d="M62 80 L90 52" {...LIMB} strokeWidth={8} />
    </>
  );
}

/** A table that compares, with ticks down the first column. */
function Compare() {
  return (
    <>
      <rect x={10} y={16} width={80} height={70} rx={7} {...LIMB} strokeWidth={6} />
      <path d="M10 34 H90 M37 16 V86 M63 16 V86" {...LIMB} strokeWidth={5} />
      {[46, 62].map((y) => (
        <g key={y}>
          <path d={`M17 ${y + 4} l5 5 l9 -11`} {...LIMB} strokeWidth={5} />
          <path d={`M45 ${y + 4} H55 M71 ${y + 4} H81`} {...LIMB} strokeWidth={5} />
        </g>
      ))}
    </>
  );
}

/** A month on the wall, a few days marked. */
function Month() {
  return (
    <>
      <rect x={12} y={20} width={76} height={70} rx={7} {...LIMB} strokeWidth={6} />
      <path d="M12 34 H88" {...LIMB} strokeWidth={12} />
      <path d="M32 10 V24 M68 10 V24" {...LIMB} strokeWidth={7} />
      {[0, 1, 2].flatMap((r) =>
        [0, 1, 2, 3].map((c) => <rect key={`${r}${c}`} x={21 + c * 15.5} y={46 + r * 13.5} width={10} height={9} rx={2} fill="currentColor" opacity={(r + c) % 3 === 0 ? 1 : 0.28} />),
      )}
    </>
  );
}

/** A spray bottle: a wipe-down. */
function Spray() {
  return (
    <>
      <path d="M30 22 H54 L60 30 H40 Z" fill="currentColor" />
      <path d="M38 30 H56 V40 H38 Z" fill="currentColor" />
      <path d="M36 42 H58 Q64 42 64 50 V84 Q64 90 58 90 H36 Q30 90 30 84 V50 Q30 42 36 42 Z" fill="currentColor" />
      <path d="M66 22 L80 16 M66 28 H82 M66 34 L80 40" {...LIMB} strokeWidth={4} />
    </>
  );
}

/** A vacuum, hose and all. */
function Vacuum() {
  return (
    <>
      <rect x={10} y={52} width={40} height={34} rx={15} fill="currentColor" />
      <circle cx={30} cy={88} r={5} fill="currentColor" />
      <path d="M44 60 Q60 30 70 18" {...LIMB} strokeWidth={6} />
      <path d="M70 18 L80 80" {...LIMB} strokeWidth={6} />
      <rect x={64} y={80} width={30} height={9} rx={4} fill="currentColor" />
    </>
  );
}

/** The oven, for a deep clean. */
function Oven() {
  return (
    <>
      <rect x={14} y={14} width={72} height={76} rx={7} fill="currentColor" />
      <rect x={24} y={38} width={52} height={40} rx={4} fill="var(--amber)" />
      <rect x={30} y={46} width={40} height={24} rx={2} fill="currentColor" />
      {[28, 44, 60].map((x) => (
        <circle key={x} cx={x} cy={26} r={4} fill="var(--amber)" />
      ))}
      <rect x={68} y={22} width={10} height={8} rx={2} fill="var(--amber)" />
    </>
  );
}

/** The kitchen bin, full: its lid up, the bag showing, and the smell. */
function BinFull() {
  return (
    <>
      <path d="M26 44 H74 L69 92 H31 Z" fill="currentColor" />
      <path d="M36 44 Q50 26 64 44 Z" fill="currentColor" />
      <rect x={20} y={30} width={44} height={8} rx={3} fill="currentColor" transform="rotate(-24 22 38)" />
      <path d="M70 10 Q76 16 70 22 M82 16 Q88 22 82 28" {...LIMB} strokeWidth={5} />
    </>
  );
}

/** Someone raising a flag: it needs doing. */
function Flag() {
  return (
    <>
      <circle cx={38} cy={16} r={9} fill="currentColor" />
      <path d="M37 29 L35 58" {...LIMB} strokeWidth={13} />
      <path d="M37 34 L58 22 M37 34 L24 50" {...LIMB} strokeWidth={8} />
      <path d="M35 58 L46 90 M35 58 L24 88" {...LIMB} strokeWidth={9} />
      <path d="M61 8 V62" {...LIMB} strokeWidth={5} />
      <path d="M63 8 H90 L82 19 L90 30 H63 Z" fill="currentColor" />
    </>
  );
}

/** A stopwatch: the hours there are to do it. */
function Clock() {
  return (
    <>
      <rect x={43} y={6} width={14} height={9} rx={2} fill="currentColor" />
      <circle cx={50} cy={55} r={34} {...LIMB} strokeWidth={9} />
      <path d="M50 55 V33 M50 55 L64 63" {...LIMB} strokeWidth={8} />
    </>
  );
}

const SIGNS: Record<SignPicture, (count: number) => ReactNode> = {
  scales: Scales,
  checklist: Checklist,
  "bins-out": BinsOut,
  away: Away,
  sofa: Sofa,
  jar: Jar,
  agreement: Agreement,
  compare: Compare,
  calendar: Month,
  people: (count) => <People count={count} />,
};

const EFFORT: Record<EffortPicture, () => ReactNode> = { "bins-out": BinsOut, spray: Spray, vacuum: Vacuum, oven: Oven };

/** The pictures a diagram's steps carry (rule-diagrams.tsx). */
export type StepPicture = "bin-full" | "flag" | "clock";

const STEPS: Record<StepPicture, () => ReactNode> = { "bin-full": BinFull, flag: Flag, clock: Clock };

/** A step's picture in a diagram, as the road signs draw them. */
export function StepPictogram({ picture }: { picture: StepPicture }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden focusable="false">
      {STEPS[picture]()}
    </svg>
  );
}

/** An article's road-sign picture; people shows as many housemates as count. */
export function SignPictogram({ picture, count = 1, className }: { picture: SignPicture; count?: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden focusable="false">
      {SIGNS[picture](count)}
    </svg>
  );
}

/** A job's picture in How much is a point. */
export function EffortPictogram({ picture }: { picture: EffortPicture }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden focusable="false">
      {EFFORT[picture]()}
    </svg>
  );
}
