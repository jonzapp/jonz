import "server-only";

import type { Database } from "@app/core";
import { createClient } from "@supabase/supabase-js";

import { visitorDbFromPool } from "@/lib/db/scope";
import { env } from "@/lib/env";

/**
 * Someone not signed in, for the public reads (the site's articles and
 * guide): the tables' rules show them what's published and nothing else.
 */
export function visitorDb() {
  const services = () =>
    createClient<Database>(env.supabaseUrl(), env.supabaseAnonKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  return visitorDbFromPool(services) ?? services();
}
