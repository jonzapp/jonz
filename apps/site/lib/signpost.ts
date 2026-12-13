// A signpost's ways in an article's MDX (components/signpost.tsx):
// <Signpost ways="Chores, shopping and bills: Flatastic | Chores dealt out fairly: Jonz" />.

/** One finger of a signpost: who that way suits, and where it goes. */
export interface SignpostWay {
  why: string;
  to: string;
}

/** The ways from the MDX: each "who it suits: where it goes", split by "|". One with no colon, or nothing either side of it, is left out. */
export function signpostWays(ways: string | undefined): SignpostWay[] {
  return (ways ?? "")
    .split("|")
    .map((way) => {
      const at = way.lastIndexOf(":");
      return at < 0 ? null : { why: way.slice(0, at).trim(), to: way.slice(at + 1).trim() };
    })
    .filter((way): way is SignpostWay => way !== null && way.why !== "" && way.to !== "");
}
