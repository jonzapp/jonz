import {
  AskUsage,
  ChatResponse,
  DEFAULT_RULES,
  draftChanges,
  groupChanges,
  draftPlan,
  offlineTurn,
  splitDraft,
  type ChatMessage,
  type Currency,
  type DraftKind,
  type GroupDef,
  type HouseDraft,
  type HouseRules,
  type IsoDow,
  type SplitChore,
  type Words,
} from '@app/core';

import { ApiRequestError } from './base';
import { addJohns, archiveJohn, loadJohnList, saveGroup, saveJohn, type JohnList } from './settings';
import { callV1 } from './v1';

// Ask Jonz and Describe your house: one turn of the chat with apps/api
// (Claude, or a starter list when Claude isn't there), then apply the changes
// an admin kept; and the chore split's chores, kept as a new house's list.
// Keeping goes through the John list's own grants and save_group, exactly as
// adding Johns and groups by hand does; the draft itself is never stored.

/**
 * Jonz's answer to the chat so far (`summary` of its start, when Jonz has
 * summed it up, then the messages since), with the draft as it stands, and
 * the house's kinds for a starter list's Johns to go in. A refusal
 * (not in the house, too many turns today) throws its sentence; if the API
 * can't be reached at all, offlineTurn answers here as the API would
 * (a starter list that fits, or the draft left as it is), so setting up a
 * house never stops here.
 */
export async function sendChat(
  houseId: string,
  messages: readonly ChatMessage[],
  { draft, words, kinds }: { draft: HouseDraft | null; words: Words; kinds: readonly DraftKind[] },
  summary: string | null = null,
): Promise<ChatResponse> {
  try {
    return await callV1('ask_house', { houseId, messages: [...messages], draft, ...(summary ? { summary } : {}) });
  } catch (e) {
    if (e instanceof ApiRequestError && e.status >= 400 && e.status < 500 && e.status !== 404) throw e;
    return offlineTurn(messages, draft, { words, kinds });
  }
}

/**
 * Add the kept Johns (by their place in the draft) to the house's list,
 * making the groups they need first. Returns how many were added.
 */
export async function keepDraft(house: { houseId: string; rules: HouseRules; groups: readonly GroupDef[]; now: Date }, draft: HouseDraft, keep: readonly number[]): Promise<number> {
  const { groups, ...rest } = house;
  return applyDraft({ ...rest, list: { johns: [], groups: [...groups] } }, { base: null, draft, keys: keep.map((i) => `add:${i}`) });
}

/**
 * The chore split's chores as a new house's first Johns ("Start this house"):
 * every one kept, in its starting kind, each counted from the house's first
 * week as a John added by hand is. Returns how many were added.
 */
export async function keepSplit(
  house: { houseId: string; timezone: string; currency: Currency; weekStarts: IsoDow; now: Date },
  chores: readonly SplitChore[],
  words: Words,
): Promise<number> {
  const { houseId, timezone, currency, weekStarts, now } = house;
  const draft = splitDraft(chores, words);
  return keepDraft({ houseId, rules: { ...DEFAULT_RULES, timezone, currency, weekStarts }, groups: [], now }, draft, draft.johns.map((_, i) => i));
}

/**
 * Apply the changes an admin ticked (draftChanges' keys) of a draft made
 * from the list `base`: make the groups they need, add the new Johns, save
 * the changed ones over what's there, and take the rest off. Each goes
 * through the list's own writes, as if by hand. Returns how many applied.
 */
export async function applyDraft(
  { houseId, rules, list, now }: { houseId: string; rules: HouseRules; list: Pick<JohnList, 'johns' | 'groups'>; now: Date },
  { base, draft, keys }: { base: HouseDraft | null; draft: HouseDraft; keys: readonly string[] },
): Promise<number> {
  const picked = draftChanges(base, draft).filter((c) => keys.includes(c.key));
  const at = picked.flatMap((c) => (c.kind === 'remove' ? [] : [c.at])).sort((a, b) => a - b);
  const plan = draftPlan(draft, at, list.groups);
  for (const group of plan.makeGroups) await saveGroup(houseId, group);
  let ids = new Map(list.groups.map((g) => [g.name, g.id]));
  if (plan.makeGroups.length > 0) {
    ids = new Map((await loadJohnList(houseId)).groups.map((g) => [g.name, g.id]));
  }
  // draftPlan keeps the draft's order, so its Johns line up with `at`.
  const planned = new Map(at.map((i, n) => [i, plan.johns[n]]));
  const written = (i: number) => {
    const { john, groupName } = planned.get(i)!;
    return { ...john, groupId: groupName ? (ids.get(groupName) ?? null) : null };
  };
  await addJohns(
    houseId,
    rules,
    picked.flatMap((c) => (c.kind === 'add' ? [written(c.at)] : [])),
    now,
  );
  // Groups the house has, with new people in them.
  const regrouped = groupChanges(base, draft).filter((g) => keys.includes(g.key));
  for (const c of regrouped) {
    const id = list.groups.find((g) => g.name === c.before.name)?.id;
    if (id) await saveGroup(houseId, { id, name: c.before.name, members: [...c.group.memberIds] });
  }
  for (const c of picked) {
    if (c.kind === 'change') {
      const was = list.johns.find((j) => j.id === c.john.id);
      // What the chat doesn't know about (keeps its day, pocket money, age) stays as it was.
      const next = written(c.at);
      if (was) await saveJohn(houseId, rules, { ...was, ...next, keepsDay: next.when === 'on_call' ? false : was.keepsDay, id: was.id }, now);
    } else if (c.kind === 'remove' && c.before.id) {
      await archiveJohn(houseId, c.before.id, now);
    }
  }
  return picked.length + regrouped.length;
}

/** The week's Ask Jonz: what's left of theirs, the house's and each person's use, and when it's back. */
export async function askUsageOf(houseId: string): Promise<AskUsage> {
  return callV1('ask_usage', { houseId });
}
