import { describe, expect, it } from "vitest";

import { adminClient, signedInUser } from "@/tests/support/clients";

/**
 * Each person's settings (20270218090000_account_settings.sql): one
 * document by name on their account, the same on every device. Saving
 * changes the names given and leaves the rest; a null takes one out. Only
 * theirs to read or change, and gone with their account.
 */

async function settingsOf(userId: string) {
  const { data } = await adminClient().from("account_settings").select("settings").eq("user_id", userId).maybeSingle();
  return data?.settings ?? null;
}

describe("your settings", () => {
  it("are none until you save one, then each one you saved", async () => {
    const ava = await signedInUser("Ava");
    expect((await ava.db.rpc("my_settings")).data).toBeNull();

    expect((await ava.db.rpc("save_settings", { p_settings: { look: "dark" } })).error).toBeNull();
    expect((await ava.db.rpc("save_settings", { p_settings: { railFolded: true } })).error).toBeNull();
    expect((await ava.db.rpc("my_settings")).data).toEqual({ look: "dark", railFolded: true });
  });

  it("change only the ones named, and a null takes one out", async () => {
    const ava = await signedInUser("Ava");
    await ava.db.rpc("save_settings", { p_settings: { look: "dark", toursSeen: ["today"] } });
    await ava.db.rpc("save_settings", { p_settings: { look: "light", toursSeen: null } });
    expect(await settingsOf(ava.userId)).toEqual({ look: "light" });
  });

  it("take only a document of settings by name", async () => {
    const ava = await signedInUser("Ava");
    const { error } = await ava.db.rpc("save_settings", { p_settings: ["dark"] });
    expect(error?.message).toMatch(/account_settings_settings_check/);
    expect(await settingsOf(ava.userId)).toBeNull();
  });

  it("are only yours to read or change", async () => {
    const ava = await signedInUser("Ava");
    const ben = await signedInUser("Ben");
    await ben.db.rpc("save_settings", { p_settings: { look: "dark" } });

    expect((await ava.db.from("account_settings").select("settings").eq("user_id", ben.userId)).data).toEqual([]);
    await ava.db.from("account_settings").update({ settings: { look: "light" } }).eq("user_id", ben.userId);
    const { error } = await ava.db.from("account_settings").insert({ user_id: ben.userId, settings: { look: "light" } });
    expect(error).not.toBeNull();
    expect(await settingsOf(ben.userId)).toEqual({ look: "dark" });
  });

  it("go with your account", async () => {
    const ava = await signedInUser("Ava");
    await ava.db.rpc("save_settings", { p_settings: { look: "dark" } });
    const { error } = await adminClient().rpc("finish_account_deletion", { p_user: ava.userId });
    expect(error).toBeNull();
    expect(await settingsOf(ava.userId)).toBeNull();
  });
});
