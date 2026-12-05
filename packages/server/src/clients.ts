// The apps allowed to connect to Jonz (MCP clients signed in through
// Supabase's OAuth server), by their OAuth client id, from MCP_CLIENT_IDS
// (comma-separated; client ids aren't secret). Unset means any app that
// registered through api.jonz.app/oauth/register may connect, which only lets
// in apps that send the person back to Claude or to their own computer.

/** The allowed client ids, or null when any registered app may connect. */
export function allowedClientIds(env: string | undefined = process.env.MCP_CLIENT_IDS): string[] | null {
  const ids = (env ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  return ids.length > 0 ? ids : null;
}

/** Whether an app (`clientId`; null for Jonz's own sign-in) may go ahead. Jonz's own tokens carry no client id and always may. */
export function clientAllowed(clientId: string | null, allowed: readonly string[] | null): boolean {
  if (clientId === null || !allowed) return true;
  return allowed.includes(clientId);
}
