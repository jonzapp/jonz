import { catchUpExample, johnDay, onCallExample, stakeExample } from "@app/core";
import { ArrowRight } from "lucide-react";
import type { CSSProperties } from "react";

import { Panel, pts } from "./diagram-panel";
import { StepPictogram, type StepPicture } from "./pictograms";

// The rules' worked examples (core's article-examples.ts), drawn in the
// articles' diagram look (docs/style/site.md): road-sign tiles for steps,
// grey for a usual week and amber for what's made up, and hazard only for
// late and missed.

/** The kitchen bin on call: what happens when it's full, what a week of it counts as, and who has it each week. */
export function OnCall() {
  const { john, respondHours, perWeek, weekPoints, weeks } = onCallExample();
  const steps: { picture: StepPicture; words: string }[] = [
    { picture: "bin-full", words: "The bin's full" },
    { picture: "flag", words: "Anyone flags it" },
    { picture: "clock", words: `Whoever's on call has ${respondHours} hours` },
  ];
  return (
    <Panel
      title="On call for the bin"
      label={`When the bin is full, anyone flags it and whoever is on call has ${respondHours} hours to take it out. It fills about ${perWeek} times a week, so a week on call counts as ${pts(weekPoints)}. On call: ${weeks.map((name, i) => `week ${i + 1} ${name}`).join(", ")}.`}
      caption={`The ${john.toLowerCase()} fills about ${perWeek} times a week, so a week on call counts as ${pts(weekPoints)} of that person's share, and they get that much less of the rest.`}
    >
      <ol className="steps">
        {steps.map((s) => (
          <li key={s.picture}>
            <span className="jsign">
              <StepPictogram picture={s.picture} />
            </span>
            <span>{s.words}</span>
          </li>
        ))}
        <li>
          <span className="jsign inkblocks">
            {Array.from({ length: weekPoints }, (_, i) => (
              <i key={i} />
            ))}
          </span>
          <span>A week on call counts as {pts(weekPoints)}</span>
        </li>
      </ol>
      <div className="sub">Who&apos;s on call</div>
      <ul className="weeks">
        {weeks.map((name, i) => (
          <li key={name}>
            <span>Week {i + 1}</span>
            <b>{name}</b>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Two weeks away, then a little more than a usual week until level, never more than half as much again. */
export function CatchUp() {
  const { usual, most, awayWeeks, weeks, weeksToLevel } = catchUpExample();
  const top = most * 1.2;
  const h = (points: number) => `${(points / top) * 100}%`;
  return (
    <Panel
      title={`Away ${awayWeeks} weeks, level in ${weeksToLevel}`}
      label={`A usual week is ${pts(usual)}. Away for weeks ${weeks.filter((w) => w.away).map((w) => w.week).join(" and ")}, ${pts(usual * awayWeeks)} behind; then ${pts(most)} a week, never more, until level after ${weeksToLevel} weeks.`}
      caption={`Two weeks away in a house that makes up time away in full: back ${pts(usual * awayWeeks)} behind, then never more than half as much again as a usual week until level.`}
    >
      <ul className="legend">
        <li>
          <i className="k-usual" />A usual week
        </li>
        <li>
          <i className="k-extra" />
          Making it up
        </li>
        <li>
          <i className="k-away" />
          Away
        </li>
        <li>
          <i className="k-most" />
          The most in a week
        </li>
      </ul>
      <div className="catch">
        <div className="plot" style={{ "--u": h(usual), "--m": h(most) } as CSSProperties}>
          <span className="ref usual">
            <em>{usual}</em>
          </span>
          <span className="ref most">
            <em>{most}</em>
          </span>
          {weeks.map((w) => (
            <div className={w.away ? "col away" : "col"} key={w.week} title={`Week ${w.week}: ${w.away ? "away" : pts(w.did)}`}>
              {w.did > usual ? <span className="extra" style={{ height: h(w.did - usual) }} /> : null}
              {w.did > 0 ? <span className="base" style={{ height: h(Math.min(w.did, usual)) }} /> : null}
            </div>
          ))}
        </div>
        <div className="axis">
          <span>Week</span>
          {weeks.map((w) => (
            <span key={w.week}>{w.week}</span>
          ))}
        </div>
        <div className="axis behind">
          <span>Behind</span>
          {weeks.map((w) => (
            <b key={w.week}>{w.behind}</b>
          ))}
        </div>
      </div>
    </Panel>
  );
}

/** One month's Stake: Sam's late and missed Johns, what Sam owes against the stake, and the rest of the house's share of it. */
export function StakeSplit() {
  const { stake, payer, forfeits, owes, ofStake, shares } = stakeExample();
  return (
    <Panel
      title="One month's Stake"
      label={`${payer} was late with one John (${forfeits[0]?.amount}) and missed one (${forfeits[1]?.amount}), so owes ${owes} of the ${stake} stake. It's shared: ${shares.map((s) => `${s.name} ${s.amount}`).join(", ")}.`}
      caption={`Nobody pays the ${stake} in: it's only the most anyone can lose in a month. What ${payer} owes is shared by the others when the month ends, the odd cent taking turns.`}
    >
      <div className="money">
        <div className="payer">
          <b className="name">{payer}</b>
          <ul>
            {forfeits.map((f) => (
              <li key={f.john}>
                <span className="tag">{f.outcome === "late" ? "Late" : "Missed"}</span>
                <span>{f.john}</span>
                <b>{f.amount}</b>
              </li>
            ))}
          </ul>
          <div className="owes">
            <span>Owes</span>
            <b>{owes}</b>
          </div>
          <span className="meter">
            <span style={{ width: `${ofStake * 100}%` }} />
          </span>
          <span className="of">The most anyone can lose: {stake}</span>
        </div>
        <ArrowRight className="arrow" aria-hidden size={28} strokeWidth={3} />
        <ul className="gets">
          {shares.map((s) => (
            <li key={s.name}>
              <span>{s.name}</span>
              <b>+{s.amount}</b>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

/** A John left undone, from its due time to missed: what it earns and costs at each stage, and when someone else can cover it. */
export function LateAndMissed() {
  const d = johnDay();
  const stages: { band: "due" | "late" | "missed"; when: string; what: string }[] = [
    { band: "due", when: "Before it's due", what: `All ${d.points} points.` },
    { band: "late", when: `Up to ${d.coverAfter} hours late`, what: `Still theirs to do: ${d.latePoints} points, and a ${d.lateFee} fee with a Stake.` },
    { band: "late", when: `${d.coverAfter} to ${d.missedAfter} hours late`, what: "Anyone else can cover it for its points. Then it counts as missed." },
    { band: "missed", when: `After ${d.missedAfter} hours`, what: `Missed: no points, a ${d.missedFee} fee with a Stake, and it comes back once.` },
  ];
  return (
    <Panel
      title="From due to missed"
      label={stages.map((s) => `${s.when}: ${s.what}`).join(" ")}
      caption={`A ${d.points}-point John with a new Jonz house's rules. Each house can change the hours and the fees.`}
    >
      <ol className="day">
        {stages.map((s) => (
          <li key={s.when} className={s.band}>
            <span className="band" />
            <b>{s.when}</b>
            <span>{s.what}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
