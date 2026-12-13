import { sampleRules, starterMonth } from "@app/core";

import { Panel, pts } from "./diagram-panel";

// Lists drawn as diagrams (core's article-examples.ts): a month of the
// starter list as blocks in each kind's bin-lid colour, and the house rules
// maker's sample as the page it writes.

/** Four weeks of the starter list, a row for each kind, a block for each point, grouped by John. */
export function MonthByKind() {
  const { kinds, total, people, each } = starterMonth();
  return (
    <Panel
      title="A month of jobs, by kind"
      label={`Four weeks of Jonz's starter list for a flat share: ${kinds.map((k) => `${k.label} ${pts(k.points)}`).join(", ")}. ${pts(total)} in all, ${each} each for ${people} housemates.`}
      caption="Each block is a point, grouped by job: four weeks of the list Jonz starts a flat share with, the kitchen bin counted each time it fills."
    >
      <ul className="kinds">
        {kinds.map((k) => (
          <li key={k.kind}>
            <span className="kl">
              <i style={{ background: `var(--bin-${k.kind})` }} />
              {k.label}
            </span>
            <span className="kb">
              {k.johns.map((j) => (
                <span className="kj" key={j.name} title={`${j.name}: ${pts(j.points)}`}>
                  {Array.from({ length: j.points }, (_, i) => (
                    <i key={i} style={{ background: `var(--bin-${k.kind})` }} />
                  ))}
                </span>
              ))}
            </span>
            <b>{k.points}</b>
          </li>
        ))}
      </ul>
      <div className="duo stats">
        <div className="plate">
          <span>The month</span>
          <b>{pts(total)}</b>
        </div>
        <div className="plate">
          <span>Each, for {people}</span>
          <b>{pts(each)}</b>
        </div>
      </div>
    </Panel>
  );
}

/** What the free house rules maker writes before anything is changed, as the page it writes, with a line for each housemate to sign. */
export function SampleAgreement() {
  const { title, parts, agreed, people } = sampleRules();
  return (
    <Panel
      title="A sample agreement"
      label={`${title}. ${parts.map((p) => `${p.heading}: ${p.lines.join(" ")}`).join(" ")} ${agreed}`}
      caption="What the free house rules maker writes for a house of three before you change anything."
    >
      <div className="sheet">
        <div className="sheettitle">{title}</div>
        <div className="sheetparts">
          {parts.map((p) => (
            <section key={p.heading}>
              <div className="sh">{p.heading}</div>
              <ul>
                {p.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <p className="agreed">{agreed}</p>
        <div className="signed">
          {people.map((name) => (
            <span key={name}>
              <i />
              {name}
            </span>
          ))}
        </div>
      </div>
    </Panel>
  );
}
