import "server-only";

import { oauthAdmin, registerClient, type OAuthAdmin } from "./oauth";

const HEADERS = { "access-control-allow-origin": "*", "cache-control": "no-store" };

/**
 * Answers POST /oauth/register: the app's registration, or an RFC 7591
 * error. A failure on Supabase's side answers server_error, with the cause
 * only in the logs.
 */
export async function answerRegistration(request: Request, admin: () => OAuthAdmin = oauthAdmin): Promise<Response> {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    input = null;
  }
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return Response.json({ error: "invalid_client_metadata", error_description: "Send the registration as a JSON object" }, { status: 400, headers: HEADERS });
  }
  try {
    const { status, body } = await registerClient(input, admin());
    return Response.json(body, { status, headers: HEADERS });
  } catch (error) {
    console.error("/oauth/register", error);
    return Response.json({ error: "server_error", error_description: "Couldn't register the app. Try again later." }, { status: 500, headers: HEADERS });
  }
}
