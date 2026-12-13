import { diagramSize, EFFORT_EXAMPLES, isArticleDiagram, monthByJohn, turnsVsPoints, type ArticleDiagram } from "@app/core";
import type { CSSProperties, ReactNode } from "react";

import { EffortPictogram } from "./pictograms";

// The articles' diagrams (Glyn's pick, 13 Dec 2026; docs/style/site.md), each
// showing one thing, with every number worked out by core
// (article-diagrams.ts). Drawn in Bin Night: amber for the way Jonz does it,
// grey for the other way, and each John in its kind's bin-lid colour.

const pts = (n: number) => (n === 1 ? "1 point" : `${n} points`);
/** The fair share to a tenth of a point: a house of 3 shares 56 points as 18.7 each. */
const share = (n: number) => String(Math.round(n * 10) / 10);

function Figure({ title, label, caption, children }: { title: string; label: string; caption: string; children: ReactNode }) {
  return (
    <figure className="fig" aria-label={label}>
      <div className="ft">{title}</div>
      {children}
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/** Four jobs as road signs, each with its points as blocks: a point is about 5 minutes. */
function EffortScale() {
  return (
    <Figure
      title="How much is a point"
      label={`A point is about 5 minutes: ${EFFORT_EXAMPLES.map((e) => `${e.job} ${pts(e.points)}`).join(", ")}.`}
      caption="A point is about 5 minutes of work, so a bathroom clean counts for more than the bins."
    >
      <ol className="jobs">
        {EFFORT_EXAMPLES.map(({ points, time, job, picture }) => (
          <li key={job}>
            <span className="jsign" aria-hidden>
              <EffortPictogram picture={picture} />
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

function Dot({ at, value, kind, side }: { at: string; value: number; kind: "turns" | "points"; side: "l" | "r" }) {
  return (
    <span className={`dot ${kind} ${side}`} style={{ left: at }} title={`${kind === "turns" ? "Taking turns" : "Balancing the points"}: ${pts(value)}`}>
      <span className="dv">{value}</span>
    </span>
  );
}

/** Each housemate's month taken in turns and balanced by points, a line each, against the fair share. */
function TurnsVsPoints({ size }: { size: string | undefined }) {
  const house = diagramSize(size);
  const { jobs, people, fair, apart, scale } = turnsVsPoints(house);
  const x = (v: number) => `${((v - scale.from) / (scale.to - scale.from)) * 100}%`;
  return (
    <Figure
      title="Same jobs, not the same work"
      label={`The same ${jobs} jobs over four weeks for ${house} housemates. Taking turns: ${pts(apart.turns)} between the most and the fewest. Balancing the points: ${pts(apart.points)}.`}
      caption={`The same ${jobs} jobs over four weeks, for ${house} housemates: the points each person does in the month.`}
    >
      <div className="duo">
        <div className="plate turns">
          <span className="key" />
          <span>Taking turns, job by job</span>
          <b>{pts(apart.turns)} apart</b>
        </div>
        <div className="plate points">
          <span className="key" />
          <span>Balancing the points</span>
          <b>{pts(apart.points)} apart</b>
        </div>
      </div>
      <div className="dumb" style={{ "--f": (fair - scale.from) / (scale.to - scale.from) } as CSSProperties}>
        <span className="fairline" />
        <span className="fairlabel">Fair share, {share(fair)}</span>
        {people.map((p) => (
          <div className="drow" key={p.name}>
            <span className="who">{p.name}</span>
            <span className="track">
              <span className="span" style={{ left: x(Math.min(p.turns, p.points)), width: `calc(${x(Math.max(p.turns, p.points))} - ${x(Math.min(p.turns, p.points))})` }} />
              <Dot at={x(p.turns)} value={p.turns} kind="turns" side={p.turns <= p.points ? "l" : "r"} />
              <Dot at={x(p.points)} value={p.points} kind="points" side={p.points < p.turns ? "l" : "r"} />
            </span>
          </div>
        ))}
      </div>
    </Figure>
  );
}

/** Each housemate's month as the Johns they did, a group to each week, in their kinds' colours, against the fair share. */
function MonthEvensOut({ size }: { size: string | undefined }) {
  const { people, kinds, fair } = monthByJohn(diagramSize(size));
  const most = Math.max(fair, ...people.map((p) => p.total)) + 1;
  return (
    <Figure
      title="No week is even, the month is"
      label={`Each housemate's month: ${people.map((p) => `${p.name} ${pts(p.total)}`).join(", ")}. The fair share is ${share(fair)}.`}
      caption="Each block is a John, grouped by week. Whoever has a heavy week gets a lighter one next."
    >
      <ul className="legend">
        {kinds.map((k) => (
          <li key={k.kind}>
            <i style={{ background: `var(--bin-${k.kind})` }} />
            {k.label}
          </li>
        ))}
      </ul>
      <div className="stack" style={{ "--f": fair / most } as CSSProperties}>
        <span className="fairline" />
        <span className="fairlabel">Fair share, {share(fair)}</span>
        {people.map((p) => (
          <div className="srow" key={p.name}>
            <span className="who">{p.name}</span>
            <span className="track">
              <span className="bar" style={{ width: `${(p.total / most) * 100}%` }}>
                {p.weeks.map((w, i) => (
                  <span className="wk" key={i} style={{ flexGrow: w.points }} title={`Week ${i + 1}: ${pts(w.points)}`}>
                    {w.johns.map((j, k) => (
                      <i key={k} style={{ flexGrow: j.points, background: `var(--bin-${j.kind})` }} title={`Week ${i + 1}: ${j.name}, ${pts(j.points)}`} />
                    ))}
                  </span>
                ))}
              </span>
              <b className="tot">{p.total}</b>
            </span>
          </div>
        ))}
      </div>
    </Figure>
  );
}

const DIAGRAMS: Record<ArticleDiagram, (size: string | undefined) => ReactNode> = {
  "effort-scale": () => <EffortScale />,
  "turns-vs-points": (size) => <TurnsVsPoints size={size} />,
  "month-evens-out": (size) => <MonthEvensOut size={size} />,
};

/** A diagram in an article's MDX: <Diagram name="turns-vs-points" size="4" />. One that doesn't exist says nothing (the admin pages won't publish it). */
export function Diagram({ name, size }: { name?: string; size?: string }) {
  return name && isArticleDiagram(name) ? DIAGRAMS[name](size) : null;
}
