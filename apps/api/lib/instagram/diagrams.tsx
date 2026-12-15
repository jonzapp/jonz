import "server-only";

import { EFFORT_EXAMPLES, fairShareShown, monthByJohn, turnsVsPoints, type ChartSize, type InstagramDiagram } from "@app/core";

import { AMBER, BIN, CARD, col, Dashes, effortImage, Foot, INK, INNER, LINE, MUTED, Over, Plate, row, TURNS_GREY } from "./look";

/**
 * The articles' diagrams as an Instagram picture draws them, with the
 * numbers core works out for the site's (article-diagrams.ts), so a post
 * and its article always agree. Drawn for `size` housemates, 2 to 6.
 */

const NAME = 170;

/** How much is a point: each job's sign, its time, and its points as amber blocks. */
function EffortScale() {
  return (
    <div style={{ ...col, marginTop: 44 }}>
      {EFFORT_EXAMPLES.map(({ points, time, job, picture }, i) => (
        <div key={job} style={{ ...row, padding: "28px 0", paddingTop: i === 0 ? 0 : 28, borderBottom: i < EFFORT_EXAMPLES.length - 1 ? `3px solid ${LINE}` : "0px solid transparent" }}>
          <Plate size={132}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={effortImage(picture)} width={92} height={92} alt="" />
          </Plate>
          <div style={{ ...col, marginLeft: 32, width: 380 }}>
            <div style={{ fontSize: 42, fontWeight: 700, lineHeight: 1.15, color: INK }}>{job}</div>
            <div style={{ marginTop: 6, fontSize: 32, color: MUTED }}>{time}</div>
          </div>
          <div style={{ ...row, marginLeft: "auto" }}>
            {Array.from({ length: points }, (_, k) => (
              <div key={k} style={{ width: 44, height: 44, marginLeft: 8, borderRadius: 6, backgroundColor: AMBER, border: `4px solid ${INK}` }} />
            ))}
            <div style={{ marginLeft: 18, width: 40, fontSize: 52, fontWeight: 900, color: INK, paddingTop: 8 }}>{String(points)}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** One of the two figures over the turns diagram: grey for taking turns, an amber plate for balancing the points. */
function StatPlate({ label, value, amber }: { label: string; value: number; amber: boolean }) {
  const words = (
    <div style={{ ...col, flex: 1 }}>
      <div style={{ fontSize: 34, fontWeight: 700, color: amber ? INK : MUTED }}>{label}</div>
      <div style={{ ...row, alignItems: "flex-end", marginTop: 6 }}>
        <div style={{ fontSize: 128, fontWeight: 900, lineHeight: 1, color: INK }}>{String(value)}</div>
        <div style={{ marginLeft: 18, marginBottom: 26, fontSize: 36, fontWeight: 700, lineHeight: 1.1, color: INK, width: 170 }}>points apart</div>
      </div>
    </div>
  );
  const width = (INNER - 28) / 2;
  if (!amber) return <div style={{ ...col, width, height: 230, borderRadius: 30, backgroundColor: CARD, border: `4px solid ${LINE}`, padding: "28px 34px" }}>{words}</div>;
  return (
    <div style={{ display: "flex", width, height: 230, borderRadius: 30, backgroundColor: AMBER, padding: 12 }}>
      <div style={{ ...col, flex: 1, border: `9px solid ${INK}`, borderRadius: 20, padding: "16px 22px" }}>{words}</div>
    </div>
  );
}

/** A dot on the turns diagram, with its number in it. */
function Dot({ left, top, size, value, amber }: { left: number; top: number; size: number; value: number; amber: boolean }) {
  return (
    <div
      style={{
        ...row,
        position: "absolute",
        left,
        top,
        width: size,
        height: size,
        borderRadius: size,
        justifyContent: "center",
        backgroundColor: amber ? AMBER : TURNS_GREY,
        border: `4px solid ${INK}`,
        fontSize: 28,
        fontWeight: 900,
        color: INK,
        paddingTop: 4,
      }}
    >
      {String(value)}
    </div>
  );
}

function Key({ amber, children }: { amber: boolean; children: string }) {
  return (
    <div style={{ ...row, marginRight: 40 }}>
      <div style={{ width: 30, height: 30, borderRadius: 30, backgroundColor: amber ? AMBER : TURNS_GREY, border: `3px solid ${INK}` }} />
      <div style={{ marginLeft: 12, fontSize: 30, color: INK, paddingTop: 4 }}>{children}</div>
    </div>
  );
}

/** Taking turns against balancing the points: how far apart each leaves the house, then each person's month both ways. */
function TurnsVsPoints({ size }: { size: ChartSize }) {
  const d = turnsVsPoints(size);
  const track = INNER - NAME - 40;
  const x = (v: number) => 20 + ((v - d.scale.from) / (d.scale.to - d.scale.from)) * track;
  const rowHeight = size <= 4 ? 84 : 66;
  const dot = size <= 4 ? 66 : 50;
  return (
    <div style={{ ...col, flex: 1, marginTop: 40 }}>
      <div style={{ ...row, flexShrink: 0, marginBottom: 22, justifyContent: "space-between" }}>
        <StatPlate label="Taking turns" value={d.apart.turns} amber={false} />
        <StatPlate label="Balancing the points" value={d.apart.points} amber />
      </div>
      <Over x={NAME + x(d.fair)}>{`Fair share, ${fairShareShown(d.fair)}`}</Over>
      <div style={{ ...col, position: "relative" }}>
        <div style={{ position: "absolute", left: NAME + x(d.fair) - 2, top: 0, display: "flex" }}>
          <Dashes height={rowHeight * d.people.length} />
        </div>
        {d.people.map((p) => (
          <div key={p.name} style={{ ...row, height: rowHeight }}>
            <div style={{ width: NAME, fontSize: 40, fontWeight: 700, color: INK }}>{p.name}</div>
            <div style={{ display: "flex", position: "relative", width: track + 40, height: rowHeight }}>
              <div style={{ position: "absolute", left: x(Math.min(p.turns, p.points)), top: rowHeight / 2 - 4, width: Math.abs(x(p.points) - x(p.turns)), height: 8, backgroundColor: LINE }} />
              <Dot left={x(p.turns) - dot / 2} top={(rowHeight - dot) / 2} size={dot} value={p.turns} amber={false} />
              <Dot left={x(p.points) - dot / 2} top={(rowHeight - dot) / 2} size={dot} value={p.points} amber />
            </div>
          </div>
        ))}
      </div>
      <div style={{ ...row, marginTop: 14 }}>
        <Key amber={false}>Taking turns</Key>
        <Key amber>Balancing the points</Key>
      </div>
      <Foot>{`A house of ${size}, the same ${d.jobs} jobs, over a month.`}</Foot>
    </div>
  );
}

/** A month balancing the points: each person's Johns as blocks in their bin-lid colours, a gap between weeks, against the fair share. */
function MonthEvensOut({ size }: { size: ChartSize }) {
  const d = monthByJohn(size);
  const totals = 90;
  const most = Math.max(d.fair, ...d.people.map((p) => p.total));
  const unit = (INNER - NAME - totals - 20) / most;
  const rowHeight = size <= 4 ? 116 : 88;
  const bar = Math.round(rowHeight * 0.65);
  const fairX = NAME + d.fair * unit;
  return (
    <div style={{ ...col, marginTop: 40 }}>
      <Over x={fairX}>{`Fair share, ${fairShareShown(d.fair)}`}</Over>
      <div style={{ ...col, position: "relative" }}>
        {d.people.map((p) => (
          <div key={p.name} style={{ ...row, height: rowHeight }}>
            <div style={{ width: NAME, fontSize: 40, fontWeight: 700, color: INK }}>{p.name}</div>
            <div style={{ ...row, height: bar }}>
              {p.weeks.flatMap((w, wi) =>
                w.johns.map((j, ji) => {
                  // A 3px gap between Johns, and 10px between weeks.
                  const gap = ji === w.johns.length - 1 && wi < p.weeks.length - 1 ? 10 : 3;
                  return (
                    <div
                      key={`${wi}-${ji}`}
                      style={{ width: j.points * unit - gap, marginRight: gap, height: bar, borderRadius: 6, backgroundColor: BIN[j.kind as keyof typeof BIN] ?? BIN.other }}
                    />
                  );
                }),
              )}
            </div>
            <div style={{ marginLeft: "auto", width: totals, justifyContent: "flex-end", display: "flex", fontSize: 48, fontWeight: 900, color: INK, paddingTop: 8 }}>{String(p.total)}</div>
          </div>
        ))}
        <div style={{ position: "absolute", left: fairX - 2, top: 0, display: "flex" }}>
          <Dashes height={rowHeight * d.people.length} />
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", marginTop: 22 }}>
        {d.kinds.map((k) => (
          <div key={k.kind} style={{ ...row, width: "50%", marginBottom: 14 }}>
            <div style={{ width: 34, height: 34, borderRadius: 6, backgroundColor: BIN[k.kind as keyof typeof BIN] }} />
            <div style={{ marginLeft: 14, fontSize: 30, color: INK, paddingTop: 4 }}>{k.label.replace(" & ", " and ")}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** One of the diagrams a post can carry, for `size` housemates. */
export function Diagram({ diagram, size }: { diagram: InstagramDiagram; size: ChartSize }) {
  if (diagram === "effort-scale") return <EffortScale />;
  if (diagram === "turns-vs-points") return <TurnsVsPoints size={size} />;
  return <MonthEvensOut size={size} />;
}
