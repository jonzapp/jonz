import type { DoorSide, frontDoor, siteNav } from "@/lib/front-door";

import { ForKind, KindSwitch } from "./door-kind";
import { Nav } from "./nav";
import { Sign } from "./sign";

type Door = ReturnType<typeof frontDoor>;

/** One side's words and ways in: the headline, its lead, Start and the invite. */
function SideWords({ side, door }: { side: DoorSide; door: Door }) {
  return (
    <>
      <h1 className="display">{side.headline}</h1>
      <p className="sub muted lead">{side.lead}</p>
      <div className="btns">
        <a className="btn amber" href={side.start.href}>
          {side.start.label}
        </a>
        <a className="btn ghost" href={door.invite.href}>
          {door.invite.label}
        </a>
      </div>
    </>
  );
}

/** The top of the front door: the ink canvas, the big sign with a phone on it, and the hazard tape under. */
export function Hero({ door, nav }: { door: Door; nav: ReturnType<typeof siteNav> }) {
  const { housemates, family } = door.sides;
  const start = (side: DoorSide) => (
    <a className="btn sm amber" href={side.start.href}>
      {side.start.label}
    </a>
  );
  return (
    <header className="hero canvas">
      <Nav nav={nav} start={<ForKind housemates={start(housemates)} family={start(family)} />} />
      <div className="wrap heroin">
        <div className="herotext">
          <KindSwitch label={door.switchLabel} kinds={door.kinds} />
          <ForKind housemates={<SideWords side={housemates} door={door} />} family={<SideWords side={family} door={door} />} />
        </div>
        <div className="heroart">
          <span className="bigsign">
            <Sign size={380} tile ink="var(--text)" />
          </span>
          <ForKind housemates={<img className="phone" src={housemates.phone} alt="" />} family={<img className="phone" src={family.phone} alt="" />} />
        </div>
      </div>
      <div className="tape" />
    </header>
  );
}
