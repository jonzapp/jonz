/**
 * The chore split page's words as Markdown, for the copy of the page that
 * search engines and AI assistants read without running the app: the same
 * heading, intro and example house the screen opens with, split by the same
 * deal (splitChores), in the screen's order.
 */
import { sampleSplit, splitChores, splitName, SPLIT_WEEKS } from "./chore-split";
import { pointsLabel } from "./format";
import type { Words } from "./words-for";

function choresTable(words: Words): string[] {
  const { chores } = sampleSplit();
  const head = [words("house.johns.name"), words("house.johns.often"), words("house.johns.effort")];
  const rows = chores.map((c) => [c.name, words("house.johns.every", { weeks: c.everyWeeks }), pointsLabel(c.points, words)]);
  return [head, head.map(() => "---"), ...rows].map((cells) => `| ${cells.join(" | ")} |`);
}

function shares(words: Words): string[] {
  return splitChores(sampleSplit(), words).flatMap((share) => [
    `### ${share.name}`,
    words("door.split.total", { points: share.total, weeks: SPLIT_WEEKS }),
    share.weeks
      .map((week, i) => {
        const johns = week.johns.length ? week.johns.map((j) => j.name).join(", ") : words("door.split.weekFree");
        return `- ${words("door.split.week", { n: i + 1 })}: ${johns}`;
      })
      .join("\n"),
  ]);
}

/** The page as Markdown: heading, intro, the example house and who does what, then what a house adds. */
export function splitMarkdown(words: Words): string {
  const list = sampleSplit();
  return [
    `# ${words("door.split.heading")}`,
    words("door.split.intro"),
    `## ${words("door.split.people")}`,
    list.people.map((p) => `- ${splitName(p, list, words)}`).join("\n"),
    `## ${words("door.split.chores")}`,
    choresTable(words).join("\n"),
    `## ${words("door.split.whoDoesWhat")}`,
    ...shares(words),
    words("door.split.startBody"),
  ].join("\n\n");
}
