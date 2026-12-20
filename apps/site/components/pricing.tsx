import { CURRENCIES, type Currency, type HouseKind } from "@app/core";
import { CheckIcon, MinusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { SPLIT_FIRST, type PricingPage, type PricingPages, type PricingSide } from "@/lib/pricing";

import { ForKind } from "./door-kind";
import { ForMoney, MoneySwitch } from "./money";
import { SignPictogram } from "./pictograms";
import { Sign } from "./sign";

// The pricing page's parts (docs/style/site.md, "Pricing"; Glyn's pick, 14
// Dec 2026): Free and the House Pass as the app's tick grid beside the
// Pass's price, splitting it with the house, and the questions people ask.
// Every word and price is the app's own (lib/pricing.ts). The page comes in
// every currency (PricingPages) so the pills switch the prices in place; the
// visit opens in `first`, the one proxy.ts picked.

/** The split's "People in the house" line, which names its sizes for a screen reader. */
const SPLIT_PEOPLE = "split-people";

/** Each side of the Housemates / Family switch, drawn by the same part. */
function BothSides({ page, draw }: { page: PricingPage; draw: (side: PricingSide, kind: HouseKind) => ReactNode }) {
  return <ForKind housemates={draw(page.sides.housemates, "housemates")} family={draw(page.sides.family, "family")} />;
}

/** What changes with the currency, drawn in each of the four, showing the one picked. */
function InMoney({ pages, first, draw }: { pages: PricingPages; first: Currency; draw: (page: PricingPage) => ReactNode }) {
  const by = Object.fromEntries(CURRENCIES.map((c) => [c, draw(pages[c])])) as Record<Currency, ReactNode>;
  return <ForMoney first={first} by={by} />;
}

/** A tick or a dash, said aloud. */
function Mark({ on, side }: { on: boolean; side: PricingSide }) {
  return on ? <CheckIcon size={22} strokeWidth={2.75} aria-label={side.yes} /> : <MinusIcon size={22} className="muted" aria-label={side.no} />;
}

/** The Pass's prices: the yearly one large with what it works out at, then monthly. */
function Price({ side }: { side: PricingSide }) {
  return (
    <div className="price">
      <p className="big">
        {side.yearly.big.amount} <span>{side.yearly.big.unit}</span>
      </p>
      <p className="muted">{side.yearly.meta}</p>
      <p className="alt">
        <b>{side.monthly.price}</b>
        <span className="muted">{side.monthly.meta}</span>
      </p>
    </div>
  );
}

type CardProps = { pages: PricingPages; first: Currency; kind: HouseKind; start: ReactNode };

/** The House Pass: its promise, its prices in the money picked, the free month, Start and the currency pills. */
function PassCard({ pages, first, kind, start }: CardProps) {
  const page = pages[first];
  const side = page.sides[kind];
  return (
    <div className="passcard">
      <div className="cardhead">
        <Sign size={40} tile />
        <h2 className="h3caps">{side.name}</h2>
      </div>
      <p className="promise">{side.promise}</p>
      <InMoney pages={pages} first={first} draw={(p) => <Price side={p.sides[kind]} />} />
      <p>{side.freeMonth}</p>
      <div className="btns">{start}</div>
      <MoneySwitch label={page.currency.label} choices={page.currency.choices} first={first} />
    </div>
  );
}

/** Free and House Pass, as House's card has them: each group once, a Free and a Pass column of ticks. */
function TickGrid({ side }: { side: PricingSide }) {
  return (
    <div className="ticks">
      <div className="tickhead" aria-hidden>
        <h2>{side.gridLabel}</h2>
        <span>{side.freeHead}</span>
        <span>{side.passHead}</span>
      </div>
      <ul className="tickrows">
        {side.rows.map((row) => (
          <li key={row.key}>
            <div>
              <b>{row.title}</b>
              <span className="muted">{row.meta}</span>
            </div>
            <span className="cell" title={side.freeHead}>
              <Mark on={row.free} side={side} />
            </span>
            <span className="cell" title={side.passHead}>
              <Mark on side={side} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The plans: the tick grid, with the House Pass beside it on a laptop (above it on a phone). */
export function Plans({ pages, first, start }: { pages: PricingPages; first: Currency; start: ReactNode }) {
  return (
    <section className="sec plans">
      <div className="wrap">
        <BothSides
          page={pages[first]}
          draw={(side, kind) => (
            <div className="plansgrid">
              <PassCard pages={pages} first={first} kind={kind} start={start} />
              <TickGrid side={side} />
            </div>
          )}
        />
      </div>
    </section>
  );
}

/** One size's part, as a road sign: as many people as the house, and what each pays a month. */
function SplitSign({ size, eachMonth }: { size: PricingPage["split"]["sizes"][number]; eachMonth: string }) {
  return (
    <div className={`splitsign size-${size.n}`}>
      <div className="post" aria-hidden>
        <div className="postsign">
          <div className="pface">
            <SignPictogram picture="people" count={size.n} className="picto" />
            <div className="pwords">
              <span className="each">{size.each}</span>
              <span>{eachMonth}</span>
            </div>
          </div>
        </div>
        <span className="pole" />
      </div>
      <p className="sr">{size.line}</p>
    </div>
  );
}

/**
 * Splitting the Pass with the house (housemates only: in a family the
 * parents pay): pick how many live there, as the chore chart's sizes are
 * picked, and the sign shows each one's part in the money picked. The
 * sizes need no script: they are a radio group, and the page's CSS shows
 * the sign for the one picked. The group is named by a line inside the ink
 * box, as the chore chart's sizes are, never a fieldset's legend: Safari
 * draws a legend on the box's top edge whatever the CSS says.
 */
export function Split({ pages, first }: { pages: PricingPages; first: Currency }) {
  const { split } = pages[first];
  return (
    <ForKind
      family={null}
      housemates={
        <section className="sec band split">
          <div className="wrap splitin">
            <div className="splittext">
              <h2 className="h2">{split.title}</h2>
              <p className="sub muted">{split.lead}</p>
              <div className="sizepick canvas" role="radiogroup" aria-labelledby={SPLIT_PEOPLE}>
                <span id={SPLIT_PEOPLE} className="small muted">
                  {split.people}
                </span>
                <div className="pills">
                  {split.sizes.map((s) => (
                    <label key={s.n} className={`pill size-${s.n}`}>
                      <input type="radio" name="people" value={s.n} defaultChecked={s.n === SPLIT_FIRST} />
                      {s.n}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <InMoney
              pages={pages}
              first={first}
              draw={(p) => (
                <div className="splitsigns">
                  {p.split.sizes.map((s) => (
                    <SplitSign key={s.n} size={s} eachMonth={p.split.eachMonth} />
                  ))}
                </div>
              )}
            />
          </div>
        </section>
      }
    />
  );
}

/** The questions people ask, and beside them where the money goes and the way to ask for a free Pass. */
export function Questions({ page }: { page: PricingPage }) {
  return (
    <section className="sec">
      <div className="wrap qmain">
        <div className="qs">
          <h2 className="h2">{page.questionsTitle}</h2>
          <BothSides
            page={page}
            draw={(side) => (
              <dl>
                {side.questions.map((q) => (
                  <div key={q.q}>
                    <dt>{q.q}</dt>
                    <dd className="muted">{q.a}</dd>
                  </div>
                ))}
              </dl>
            )}
          />
        </div>
        <aside className="railcta qaside">
          <p>{page.fair.money}</p>
          <p>{page.fair.hardship}</p>
          <div className="btns">
            <a className="btn ghost sm" href={page.fair.askFree.href}>
              {page.fair.askFree.label}
            </a>
          </div>
          <a className="small termslink" href={page.fair.terms.href}>
            {page.fair.terms.label}
          </a>
        </aside>
      </div>
    </section>
  );
}
