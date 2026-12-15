import type { GraphIo } from "@/lib/instagram/graph";

/** One call Instagram was sent: its method, path (after the version), and fields. */
export interface SentCall {
  method: "GET" | "POST";
  path: string;
  fields: Record<string, string>;
}

/** How the pretend Instagram answers: each container's checks in turn (the last repeats), a refused token, or a refused publish. */
export interface Pretend {
  statuses?: string[];
  refuseToken?: string;
  refusePublish?: string;
}

/**
 * A pretend Instagram (graph.instagram.com) for the tests: it keeps every
 * call, gives containers ids in turn, and answers as `pretend` says. Its
 * wait doesn't wait, and counts the waits.
 */
export function pretendInstagram(pretend: Pretend = {}) {
  const calls: SentCall[] = [];
  const checks = new Map<string, number>();
  let made = 0;
  let waits = 0;
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const reply = (call: SentCall): Response => {
    if (pretend.refuseToken && call.fields.access_token === pretend.refuseToken) return answer({ error: { message: "Error validating access token", code: 190 } }, 400);
    if (call.path === "me") return answer({ user_id: "17841400000000000", username: "jonz.app" });
    if (call.path === "refresh_access_token") return answer({ access_token: `renewed-${call.fields.access_token}`, token_type: "bearer", expires_in: 5184000 });
    if (call.path.endsWith("/media")) return answer({ id: `container-${++made}` });
    if (call.path.endsWith("/media_publish")) return pretend.refusePublish ? answer({ error: { message: pretend.refusePublish, code: 9 } }, 400) : answer({ id: "media-1" });
    if (call.path === "media-1") return answer({ permalink: "https://www.instagram.com/p/Jonz123/", id: "media-1" });
    const seen = checks.get(call.path) ?? 0;
    checks.set(call.path, seen + 1);
    const statuses = pretend.statuses ?? ["FINISHED"];
    return answer({ status_code: statuses[Math.min(seen, statuses.length - 1)], id: call.path });
  };
  const io: GraphIo = {
    fetch: async (input, init) => {
      const url = new URL(String(input));
      const post = init?.method === "POST";
      const fields = Object.fromEntries((post ? new URLSearchParams(String(init?.body)) : url.searchParams).entries());
      const call: SentCall = { method: post ? "POST" : "GET", path: url.pathname.replace(/^\/(v\d+\.\d+\/)?/, ""), fields };
      calls.push(call);
      return reply(call);
    },
    wait: async () => {
      waits += 1;
    },
  };
  return { io, calls, waits: () => waits };
}
