import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser";
import { describe, expect, it } from "vitest";

import { EN, EN_FILES, FR_FILES, type WordId } from "./locales";
import { joinPreview, joinSign } from "./share";
import { stringsOf } from "./strings-of";
import { LANGUAGES, wordsFor, type WordValues } from "./words-for";

/**
 * Families read their own words (docs/style/words.md, "Families"). A line
 * that names housemates or admins either suits both kinds of house, or sits
 * in the words files (locales/en/) as `{kind, select, family {…} other {…}}`,
 * a whole sentence for each. These checks keep it so.
 */

/** Words a family must never read. */
const HOUSE_ONLY = /\b(housemates?|flatmates?|admins?)\b/i;

/** The same in French: coloc, colocataire, colocation, admin. */
const HOUSE_ONLY_FR = /(^|[^\p{L}])(colocs?|colocataires?|colocations?|admins?)(?![\p{L}])/iu;

/** Lines a family never sees, so they need no family sentence, and why. */
const HOUSEMATES_ONLY: Partial<Record<WordId, string>> = {
  "common.report.role.admin": "the owner's Inbox names a reporter's role as the database does",
  "common.report.role.member": "the owner's Inbox names a reporter's role as the database does",
  "common.staging.demoBody": "staging's demo house is a housemates house",
  "ask.draft.starter.flat_share.meta": "names the flat-share starter list, picked by name in any house",
  "ask.draft.starter.flat_share.title": "the flat-share starter list's name (in French, Colocation), picked by name in any house",
  "errors.ask_limit": "the owner's Ask Jonz limit, which points at the owner's admin pages",
  "people.connectedApps.owner": "the owner's switch for a connected app, which only the owner sees, names the owner's admin pages",
  "people.connectedApps.ownerClaudeOnly": "the owner's switch for a connected app, which only the owner sees, names the owner's admin pages",
  "errors.claude_only": "turning on the owner's switch for a connected app, which only the owner can, names the owner's admin pages",
  "people.connectedApps.ownerNoAuthenticator": "the owner's switch for a connected app, which only the owner sees, names the owner's admin pages",
  "people.connectedApps.ownerSaved": "the owner's switch for a connected app, which only the owner sees, names the owner's admin pages",
  "people.connectedApps.ownerRemoved": "the owner's switch for a connected app, which only the owner sees, names the owner's admin pages",
  "people.connectedApps.sinceOwner": "the owner's switch for a connected app, which only the owner sees, names the owner's admin pages",
  "people.approve.noAuthenticator": "approving an admin page change, which only the owner is asked, names the owner's admin page",
  "people.approve.ownerBody": "an admin page change waiting for the owner's OK, which only the owner is asked, names the owner's admin pages",
  "door.newHouse.intro": "a family reads house.family.newIntro through newHouseWords",
  "house.family.kinds.housemates": "Rules' switch between the two kinds names both on purpose",
  "house.family.forKind.housemates": "the front door's switch between the two kinds names both on purpose",
  "house.kindSwitch.keep": "Rules' switch between the two kinds names both on purpose",
  "house.kindSwitch.toFamilyNow": "Rules' switch between the two kinds names both on purpose",
  "house.kindSwitch.toFamilyLater": "Rules' switch between the two kinds names both on purpose",
  "house.kindSwitch.toHousematesTitle": "Rules' switch between the two kinds names both on purpose",
  "house.kindSwitch.toHousemates": "Rules' switch between the two kinds names both on purpose",
  "house.kindSwitch.toHousematesConfirm": "Rules' switch between the two kinds names both on purpose",
  "house.kindSwitch.done.housemates": "Rules' switch between the two kinds names both on purpose",
  "house.kindSwitch.done.kept": "Rules' switch between the two kinds names both on purpose",
  "house.kindSwitch.wall.kept": "Rules' switch between the two kinds names both on purpose",
  "house.kindSwitch.wall.housemates": "Rules' switch between the two kinds names both on purpose",
  "house.pass.free": "a family reads house.familyPass.free through passWords",
  "door.rules.intro": "the house rules maker is a public page for people about to share a place, named as they search for it",
  "door.rules.about": "the house rules maker is a public page for people about to share a place, named as they search for it",
  "door.articles.lead": "the articles are public pages for people who share a house, named as they search for them",
  "door.articles.group.sharing": "the articles are public pages for people who share a house, named as they search for them",
  "site.tools.rules.body": "the site's front door names the house rules maker for people about to share a place, as its own page does",
  "site.foot.line": "the site's foot says who Jonz is for, both kinds by name",
  "site.door.title": "jonz.app's title in search results is for people who share a house, named as they search for it",
};

/** Every gap a line has, by name, and what kind of gap it is. */
function gaps(elements: MessageFormatElement[], out = new Map<string, MessageFormatElement>()) {
  for (const e of elements) {
    if (e.type === TYPE.literal || e.type === TYPE.pound) continue;
    if (!out.has(e.value)) out.set(e.value, e);
    if (e.type === TYPE.select || e.type === TYPE.plural) for (const o of Object.values(e.options)) gaps(o.value, out);
    if (e.type === TYPE.tag) gaps(e.children, out);
  }
  return out;
}

/** The ways a line can be read, in English or French: every select's options and a few counts, with names in the other gaps. */
/** Every French line by id, put together once: merging the files again for every line, in every language, made the test too slow to finish in time. */
const FRENCH = Object.assign({}, ...Object.values(FR_FILES)) as Record<string, string>;

function readings(id: WordId): WordValues[] {
  let all: WordValues[] = [{}];
  const french: string | undefined = FRENCH[id];
  for (const [name, e] of gaps(parse(EN[id]), french ? gaps(parse(french)) : undefined)) {
    if (name === "kind") continue;
    const values: (string | number)[] =
      e.type === TYPE.select ? Object.keys(e.options) : e.type === TYPE.plural || e.type === TYPE.number ? [0, 1, 2, 5] : ["Sam"];
    all = all.flatMap((v) => values.map((x) => ({ ...v, [name]: x })));
  }
  return all;
}

/** Other files' strings that may say housemate, and why. */
const FILE_REASONS: Record<string, RegExp[]> = {
  // The Wall's line for the switch between the two kinds, by its id.
  "wall-sentence.ts": [/^house\.kindSwitch\./],
  // The switch between the two kinds names both.
  "wall.ts": [/the house housemates/i, /the house as housemates/i],
  // A page's <When house="housemates"> names the kind of house it asks about; its own words say nothing.
  "page-blocks.ts": [/house="?housemates/i, /"housemates"/, /<When house=/i, /staked, unstaked, family or housemates/i],
  // The style page's sample replies, about a sample house of housemates.
  "reply-samples.ts": [/./],
  // Ask Jonz's and the roles' own descriptions of paying the Stake, which a family hasn't got.
  "operations.ts": [/between housemates/i, /between housemates and family/i],
  "permissions.ts": [/between housemates/i],
  // How it works says a family is not housemates; the primer for an assistant (HOW_JONZ_WORKS) names both kinds.
  "how-it-works.ts": [/is housemates, not a family/i, /a housemate can question a tick/i, /^- A chore is called a John\./],
  // The owner's house panel names the kind of house; only the owner reads it.
  "owner-houses.ts": [/^Housemates$/],
  // A bug report's role, read by the owner, not the house.
  "reports.ts": [/^housemate$/],
  // The legal pages are about every kind of house.
  "legal.ts": [/./],
  // Staging's demo house is housemates.
  "staging.ts": [/./],
  // The deal's test houses, never shown.
  "steady-houses.ts": [/./],
  // The articles are public pages for people who share a house, in the words they search with (English only, as the legal pages are).
  "articles.ts": [/./],
  // The chore charts drawn in the site's articles name each housemate's column.
  "chore-charts.ts": [/./],
  // The articles' addresses, which pick each article's road-sign picture.
  "article-signs.ts": [/./],
};

describe("wordsFor", () => {
  it("gives a family its own lines and housemates theirs", () => {
    const family = wordsFor("en", "family");
    const house = wordsFor("en", "housemates");
    expect(family("today.nextUp.invite")).toBe("Invite your family");
    expect(house("today.nextUp.invite")).toBe("Invite housemates");
    expect(family("common.members", { count: 4 })).toBe("4 in the family");
    expect(house("common.members", { count: 1 })).toBe("1 housemate");
    expect(house("common.members", { count: 4 })).toBe("4 housemates");
    expect(house("today.nextUp.soFar", { count: 1 })).toBe("Just you so far");
    expect(family("today.nextUp.soFar", { count: 4 })).toBe("4 in the family so far");
    expect(family("house.setup.canChange", { names: "Sam", count: 1 })).toBe("Sam (parent) can change these.");
    expect(house("house.setup.canChange", { names: "Sam and Tom", count: 2 })).toBe("Sam and Tom (admins) can change these.");
  });

  it("names the family on its join link's card", () => {
    expect(joinSign({ name: "The Parks", members: 4, kind: "family" }).plate).toBe("Join the family on Jonz.");
    expect(joinPreview("TRC4QX7M", { name: "The Parks", members: 4, kind: "family" }).description).toMatch(/^4 in the family\./);
  });

  it("fails loudly on a line's missing gap while building", () => {
    expect(() => wordsFor("en", "family")("house.admins.make")).toThrow();
  });
});

describe("the words files", () => {
  it("start every id with the file's name, once across all of them", () => {
    const seen = new Set<string>();
    for (const [file, lines] of Object.entries(EN_FILES)) {
      for (const id of Object.keys(lines)) {
        expect(id.startsWith(`${file}.`), id).toBe(true);
        expect(seen.has(id), id).toBe(false);
        seen.add(id);
      }
    }
  });

  it("are all ICU messages that read for both kinds of house, in every language", () => {
    for (const language of LANGUAGES) {
      for (const id of Object.keys(EN) as WordId[]) {
        for (const values of readings(id)) {
          expect(wordsFor(language, "housemates")(id, values), id).not.toBe("");
          expect(wordsFor(language, "family")(id, values), id).not.toBe("");
        }
      }
    }
  });
});

/** Every gap in a line as "name:kind", each once and sorted, so two languages' lines can be compared. */
function gapShape(elements: MessageFormatElement[], out = new Set<string>()): string[] {
  for (const e of elements) {
    if (e.type === TYPE.literal || e.type === TYPE.pound) continue;
    out.add(`${e.value}:${e.type}`);
    if (e.type === TYPE.select || e.type === TYPE.plural) for (const o of Object.values(e.options)) gapShape(o.value, out);
    if (e.type === TYPE.tag) gapShape(e.children, out);
  }
  return [...out].sort();
}

describe("the French words (locales/fr/)", () => {
  it("has every line English has, but the owner's pages, each in its own file", () => {
    for (const [file, lines] of Object.entries(EN_FILES)) {
      const fr: Record<string, string> = FR_FILES[file as keyof typeof FR_FILES];
      for (const id of Object.keys(fr)) expect(id in lines, `${id} isn't an English line`).toBe(true);
      if (file === "admin") continue;
      for (const id of Object.keys(lines)) expect(id in fr, `${id} has no French`).toBe(true);
    }
  });

  it("has the same gaps as English, line by line", () => {
    for (const lines of Object.values(FR_FILES) as Record<string, string>[]) {
      for (const [id, line] of Object.entries(lines)) {
        const en = gapShape(parse(EN[id as WordId]));
        // The Wall gives `you` with every `who`, so a French verb can follow "Tu" where English says "You ticked".
        const fr = gapShape(parse(line)).filter((g) => g !== `you:${TYPE.select}` || en.includes(g) || !en.includes(`who:${TYPE.argument}`));
        expect(fr, id).toEqual(en);
      }
    }
  });

  it("writes an apostrophe as ’, since ' starts quoted text in a line", () => {
    for (const lines of Object.values(FR_FILES) as Record<string, string>[]) {
      for (const [id, line] of Object.entries(lines)) expect(line.includes("'"), id).toBe(false);
    }
  });
});

describe("a family's words", () => {
  it("never names housemates or admins in a family's line", () => {
    const family = wordsFor("en", "family");
    const wrong = (Object.keys(EN) as WordId[])
      // The owner's admin pages (admin.*) are read by the owner, never by a family.
      .filter((id) => !HOUSEMATES_ONLY[id] && !id.startsWith("admin."))
      .flatMap((id) => readings(id).map((v) => `${id}: ${family(id, v)}`))
      .filter((line) => HOUSE_ONLY.test(line.slice(line.indexOf(": ") + 2)));
    expect(wrong, "give the line a family sentence: {kind, select, family {…} other {…}}").toEqual([]);
  });

  it("never names housemates or admins in a family's French line", () => {
    const family = wordsFor("fr", "family");
    const wrong = (Object.keys(EN) as WordId[])
      .filter((id) => !HOUSEMATES_ONLY[id] && !id.startsWith("admin."))
      .flatMap((id) => readings(id).map((v) => `${id}: ${family(id, v)}`))
      .filter((line) => HOUSE_ONLY_FR.test(line.slice(line.indexOf(": ") + 2)));
    expect(wrong, "give the line a family sentence: {kind, select, family {…} other {…}}").toEqual([]);
  });

  it("says housemate or admin outside the words files only where a family never reads it", () => {
    const found: string[] = [];
    const others = readdirSync(__dirname).filter((f) => f.endsWith(".ts") && !f.includes(".test."));
    for (const file of others) {
      const allowed = FILE_REASONS[file] ?? [];
      for (const s of stringsOf(readFileSync(join(__dirname, file), "utf8"))) {
        if (/\bhousemates?\b/i.test(s) && !/^housemates$/.test(s) && !allowed.some((r) => r.test(s))) found.push(`${file}: ${s}`);
      }
    }
    expect(found, "say it so it suits a family too, or move it into a words file with a family sentence").toEqual([]);
  });
});
