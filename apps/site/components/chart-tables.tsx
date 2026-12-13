import { chartAnchor, CHART_SIZES, chartSpreadLine, chartTable, SPLIT_WEEKS, type ChartSize, type ChartTable } from "@app/core";
import type { ComponentProps } from "react";

import { Diagram } from "@/components/visuals";

/** A table that scrolls on its own on a narrow phone, never the page. */
export function Table(props: ComponentProps<"table">) {
  return (
    <div className="tablewrap">
      <table {...props} />
    </div>
  );
}

/** One of a chore chart's tables: its jobs, a week, or everyone's points. */
export function ChartTableView({ table }: { table: ChartTable }) {
  return (
    <Table>
      <thead>
        <tr>
          {table.head.map((cell) => (
            <th key={cell}>{cell}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row, i) => (
          <tr key={i}>
            {row.map((cell, j) => (
              <td key={j}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

const WEEKS = Array.from({ length: SPLIT_WEEKS }, (_, i) => i + 1);

/** The sizes to pick from, the one being read marked: each a link to its month, so it works with no script and an address can open on one. */
function SizePicker({ size }: { size: ChartSize }) {
  return (
    <nav className="sizepick canvas" aria-label="How many of you">
      <span className="small muted">How many of you?</span>
      <ul className="pills">
        {CHART_SIZES.map((n) => (
          <li key={n}>
            <a className={n === size ? "pill on" : "pill"} href={`#${chartAnchor(n)}`} aria-current={n === size ? "true" : undefined} aria-label={`${n} housemates`}>
              {n}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** One size's month: how even it came out, the jobs, each week, the month evening out, and taking turns against it. */
function SizeMonth({ size }: { size: ChartSize }) {
  return (
    <>
      <p>{chartSpreadLine(size)}</p>
      <h3>The chores</h3>
      <ChartTableView table={chartTable(size, "jobs")} />
      {WEEKS.map((week) => (
        <div key={week}>
          <h3>Week {week}</h3>
          <ChartTableView table={chartTable(size, "week", week)} />
        </div>
      ))}
      <h3>How it evens out</h3>
      <Diagram name="month-evens-out" size={String(size)} />
      <h3>Taking turns instead</h3>
      <Diagram name="turns-vs-points" size={String(size)} />
    </>
  );
}

/**
 * Every size's month in one place, one shown at a time (Glyn's pick, 13
 * December 2026: one chore chart article, pick 2 to 6). All five are in the
 * page, so search engines read every one; the one an address names
 * (#for-3-housemates) shows, or `open` when it names none. CSS does the
 * showing (:target), so it needs no script.
 */
export function ChartMonths({ open }: { open: ChartSize }) {
  return (
    <div className="months">
      {CHART_SIZES.map((size) => (
        <section key={size} id={chartAnchor(size)} className="month" data-open={size === open ? "" : undefined} aria-label={`A month for ${size} housemates`}>
          <SizePicker size={size} />
          <SizeMonth size={size} />
        </section>
      ))}
    </div>
  );
}
