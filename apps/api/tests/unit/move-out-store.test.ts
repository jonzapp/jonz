import { describe, expect, it, vi } from "vitest";

import { clearOldRecords, keepRecord } from "@/lib/move-out/store";
import type { AdminClient } from "@/lib/supabase/admin";

// Where a move-out record waits (lib/move-out/store.ts): kept in the person's
// own folder behind an hour's link, and cleared by the clock after a day.

const now = new Date("2026-12-10T12:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();

/** A stand-in for Storage's records bucket: its folders and their files. */
function storage(folders: Record<string, { name: string; created_at: string }[]>) {
  const bucket = {
    upload: vi.fn().mockResolvedValue({ data: {}, error: null }),
    createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: "https://db.example/storage/v1/object/sign/move-out-records/x.pdf?token=tok%2B1" }, error: null }),
    list: vi.fn(async (prefix: string) => ({ data: prefix === "" ? Object.keys(folders).map((name) => ({ name })) : folders[prefix], error: null })),
    remove: vi.fn().mockResolvedValue({ data: [], error: null }),
  };
  const from = vi.fn(() => bucket);
  return { db: { storage: { from } } as unknown as AdminClient, bucket, from };
}

describe("a move-out record's keeping", () => {
  it("is put in the person's own folder as a PDF, and answered with a link on the site", async () => {
    const { db, bucket, from } = storage({});
    const url = await keepRecord(db, { site: "https://jonz.app", userId: "u1" }, Buffer.from("%PDF"));
    expect(from).toHaveBeenCalledWith("move-out-records");
    const [path, , options] = bucket.upload.mock.calls[0];
    expect(path).toMatch(/^u1\/[0-9a-f-]{36}\.pdf$/);
    expect(options).toEqual({ contentType: "application/pdf", upsert: false });
    expect(bucket.createSignedUrl).toHaveBeenCalledWith(path, 3600);
    expect(url).toBe(`https://jonz.app/files/see/move-out-records/${path}?token=tok%2B1`);
  });

  it("clears every record older than a day, folder by folder, and leaves newer ones", async () => {
    const { db, bucket } = storage({
      u1: [{ name: "a.pdf", created_at: hoursAgo(25) }, { name: "b.pdf", created_at: hoursAgo(2) }],
      u2: [{ name: "c.pdf", created_at: hoursAgo(1) }],
      u3: [{ name: "d.pdf", created_at: hoursAgo(48) }],
    });
    expect(await clearOldRecords(db, now)).toBe(2);
    expect(bucket.remove.mock.calls).toEqual([[["u1/a.pdf"]], [["u3/d.pdf"]]]);
  });
});
