import { CATEGORY_LABEL, chartHouse, splitChores, wordsFor, type Category, type ChartSize } from "@app/core";
import type { CSSProperties, ReactNode } from "react";

import { JOB_PICTURES } from "./pictograms";

// DRAFT for Glyn's pick (13 Dec 2026): diagrams in the articles, every
// number worked out by the deal (the chore charts' houses), drawn in Bin
// Night: amber for the way Jonz does it, grey for the other way, and each
// John in its kind's bin-lid colour.

const WORDS = wordsFor("en", "housemates");

/** A size's house and its month, dealt by Jonz, and the same jobs taken in turns. */
function months(size: ChartSize) {
  const house = chartHouse(size);
  const shares = splitChores(house, WORDS);
  const kinds = new Map(house.chores.map((c) => [c.id, c.preset as Category]));
  const n = house.people.length;
  const turns = house.people.map((p) => ({ name: p.name, total: 0 }));
  for (let w = 0; w < 4; w++) {
    const due = house.chores.filter((c) => shares.some((s) => s.weeks[w]?.johns.some((j) => j.id === c.id)));
    for (const c of due) turns[(house.chores.indexOf(c) + w) % n]!.total += c.points;
  }
  const fair = shares.reduce((sum, s) => sum + s.total, 0) / n;
  return { house, shares, turns, kinds, fair };
}

const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
const pts = (n: number) => (n === 1 ? "1 point" : `${n} points`);

function Figure({ title, label, caption, children }: { title: string; label: string; caption?: string; children: ReactNode }) {
  return (
    <figure className="fig" aria-label={label}>
      <div className="ft">{title}</div>
      {children}
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}

// --- How much is a point -----------------------------------------------------------------

const JOBS = [
  { points: 1, time: "5 minutes", job: "Bins out", Picture: JOB_PICTURES.BinsOut },
  { points: 2, time: "15 minutes", job: "Kitchen wipe-down", Picture: JOB_PICTURES.Spray },
  { points: 3, time: "Half an hour", job: "Vacuum and mop", Picture: JOB_PICTURES.Vacuum },
  { points: 5, time: "An hour", job: "Kitchen deep clean", Picture: JOB_PICTURES.Oven },
] as const;

/** Four jobs as road signs, each with its points as blocks: a point is about 5 minutes. */
function EffortScale() {
  return (
    <Figure
      title="How much is a point"
      label="A point is about 5 minutes: bins out 1 point, a kitchen wipe-down 2, vacuum and mop 3, a kitchen deep clean 5."
      caption="A point is about 5 minutes of work, so a bathroom clean counts for more than the bins."
    >
      <ol className="jobs">
        {JOBS.map(({ points, time, job, Picture }) => (
          <li key={job}>
            <span className="jsign" aria-hidden>
              <svg viewBox="0 0 100 100">
                <Picture />
              </svg>
            </span>
            <span className="jname">{job}</span>
            <span className="jtime">{time}</span>
            <span className="blocks" title={pts(points)}>
              {Array.from({ length: points }, (_, i) => (
                <i key={i} />
              ))}
              <b>{points}</b>
            </span>
          </li>
        ))}
      </ol>
    </Figure>
  );
}

// --- Taking turns against balancing the points -------------------------------------------

/** Where a number sits on a row's track, as a share of its width. */
function scale(lo: number, hi: number) {
  return (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
}

function Dot({ at, value, kind, side }: { at: string; value: number; kind: "turns" | "points"; side: "l" | "r" }) {
  return (
    <span className={`dot ${kind} ${side}`} style={{ left: at }} title={`${kind === "turns" ? "Taking turns" : "Balancing the points"}: ${pts(value)}`}>
      <span className="dv">{value}</span>
    </span>
  );
}

/** Each housemate's month both ways, on one line each, against the fair share. */
function TurnsVsPoints() {
  const { house, shares, turns, fair } = months(4);
  const all = [...turns.map((t) => t.total), ...shares.map((s) => s.total)];
  const lo = Math.floor(Math.min(...all) / 2) * 2 - 2;
  const hi = Math.ceil(Math.max(...all) / 2) * 2 + 2;
  const x = scale(lo, hi);
  const apart = { turns: spread(turns.map((t) => t.total)), points: spread(shares.map((s) => s.total)) };
  return (
    <Figure
      title="Same jobs, not the same work"
      label={`The same ${house.chores.length} jobs over four weeks for 4 housemates. Taking turns: ${apart.turns} points between the most and the fewest. Balancing the points: ${apart.points}.`}
      caption={`The same ${house.chores.length} jobs over four weeks, for 4 housemates: the points each person does in the month.`}
    >
      <div className="duo">
        <div className="plate turns">
          <span className="key" />
          <span>Taking turns, job by job</span>
          <b>{apart.turns} points apart</b>
        </div>
        <div className="plate points">
          <span className="key" />
          <span>Balancing the points</span>
          <b>{apart.points} points apart</b>
        </div>
      </div>
      <div className="dumb" style={{ "--f": (fair - lo) / (hi - lo) } as CSSProperties}>
        <span className="fairline" />
        <span className="fairlabel">Fair share, {fair}</span>
        {shares.map((s, i) => {
          const t = turns[i]!.total;
          const [a, b] = t < s.total ? [t, s.total] : [s.total, t];
          return (
            <div className="drow" key={s.id}>
              <span className="who">{s.name}</span>
              <span className="track">
                <span className="span" style={{ left: x(a), width: `calc(${x(b)} - ${x(a)})` }} />
                <Dot at={x(t)} value={t} kind="turns" side={t <= s.total ? "l" : "r"} />
                <Dot at={x(s.total)} value={s.total} kind="points" side={s.total < t ? "l" : "r"} />
              </span>
            </div>
          );
        })}
      </div>
    </Figure>
  );
}

// --- A month in a house -------------------------------------------------------------------

/** Each housemate's month as the Johns they did, week by week, in their kinds' colours. */
function MonthByJob({ size = 4 }: { size?: ChartSize }) {
  const { shares, kinds, fair } = months(size);
  const most = Math.max(fair, ...shares.map((s) => s.total)) + 1;
  const used = [...new Set(shares.flatMap((s) => s.weeks.flatMap((w) => w.johns.map((j) => kinds.get(j.id)!))))];
  return (
    <Figure
      title="No week is even, the month is"
      label={`Each housemate's month: ${shares.map((s) => `${s.name} ${s.total} points`).join(", ")}. The fair share is ${fair}.`}
      caption="Each block is a John, grouped by week. Whoever has a heavy week gets a lighter one next."
    >
      <ul className="legend">
        {used.map((k) => (
          <li key={k}>
            <i style={{ background: `var(--bin-${k})` }} />
            {CATEGORY_LABEL[k]}
          </li>
        ))}
      </ul>
      <div className="stack" style={{ "--f": fair / most } as CSSProperties}>
        <span className="fairline" />
        <span className="fairlabel">Fair share, {fair}</span>
        {shares.map((s) => (
          <div className="srow" key={s.id}>
            <span className="who">{s.name}</span>
            <span className="track">
              <span className="bar" style={{ width: `${(s.total / most) * 100}%` }}>
                {s.weeks.map((w, i) => (
                  <span className="wk" key={i} style={{ flexGrow: w.points }} title={`Week ${i + 1}: ${pts(w.points)}`}>
                    {w.johns.map((j, k) => (
                      <i key={k} style={{ flexGrow: j.points, background: `var(--bin-${kinds.get(j.id)})` }} title={`Week ${i + 1}: ${j.name}, ${pts(j.points)}`} />
                    ))}
                  </span>
                ))}
              </span>
              <b className="tot">{s.total}</b>
            </span>
          </div>
        ))}
      </div>
    </Figure>
  );
}

const DIAGRAMS: Record<string, () => ReactNode> = {
  "effort-scale": EffortScale,
  "turns-vs-points": TurnsVsPoints,
  "month-evens-out": () => <MonthByJob />,
};

/** A diagram in an article's MDX: <Diagram name="effort-scale" />. One it doesn't know says nothing. */
export function Diagram({ name }: { name?: string }) {
  const draw = name ? DIAGRAMS[name] : undefined;
  return draw ? draw() : null;
}
