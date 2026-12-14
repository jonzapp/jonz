import { describe, expect, it } from "vitest";

import { CONFIG } from "./config.mjs";
import { authProblems, authSettings, stagingAuthProblems, stagingAuthSettings } from "./lib.mjs";
import { appleProblems, providerFields } from "./sign-in.mjs";

const GOOGLE = { clientId: "123-abc.apps.googleusercontent.com", secret: "shh" };
const APPLE_ON = { ...CONFIG, apple: { enabled: true } };
const SMTP = { smtp_host: "smtp.resend.com", smtp_port: 465, smtp_user: "resend", smtp_admin_email: "hello@jonz.app" };

describe("Sign in with Apple in Supabase", () => {
  it("stays off until the Apple developer account is set up", () => {
    expect(CONFIG.apple.enabled).toBe(false);
    expect(providerFields(CONFIG, null)).toEqual({ external_azure_enabled: false, external_apple_enabled: false });
    expect(appleProblems({ external_apple_enabled: false }, CONFIG)).toEqual([]);
  });

  it("flags Apple switched on by hand before config.mjs says so", () => {
    expect(appleProblems({ external_apple_enabled: true }, CONFIG)).toEqual([
      "Sign in with Apple is on, but config.mjs has it off until the Apple developer account is set up",
    ]);
  });

  it("once on, takes the website's Services ID first, then the iPhone app's App ID, and no secret", () => {
    const fields = providerFields(APPLE_ON, null);
    expect(fields).toEqual({ external_azure_enabled: false, external_apple_enabled: true, external_apple_client_id: "app.jonz.web,app.jonz" });
    expect(fields).not.toHaveProperty("external_apple_secret");
    expect(appleProblems(fields, APPLE_ON)).toEqual([]);
  });

  it("reads back what's wrong once on", () => {
    expect(appleProblems({ external_apple_enabled: false, external_apple_client_id: "app.jonz.web,app.jonz" }, APPLE_ON)).toEqual(["Sign in with Apple is off"]);
    expect(appleProblems({ external_apple_enabled: true, external_apple_client_id: "dev.glyn.jonz" }, APPLE_ON)).toEqual([
      "Apple's client IDs aren't app.jonz.web,app.jonz",
    ]);
  });

  it("goes the same way for production and staging, beside Google, with Microsoft off", () => {
    const production = authSettings(APPLE_ON, GOOGLE, {});
    const staging = stagingAuthSettings(APPLE_ON, { google: GOOGLE });
    for (const body of [production, staging]) {
      expect(body).toMatchObject({
        external_apple_enabled: true,
        external_apple_client_id: "app.jonz.web,app.jonz",
        external_google_enabled: true,
        external_azure_enabled: false,
      });
    }
    expect(authProblems({ ...SMTP, ...production }, APPLE_ON, GOOGLE)).toEqual([]);
    expect(authProblems({ ...SMTP, ...production, external_apple_enabled: false }, APPLE_ON, GOOGLE)).toEqual(["Sign in with Apple is off"]);
    expect(stagingAuthProblems(staging, APPLE_ON, { google: GOOGLE })).toEqual([]);
    expect(stagingAuthProblems({ ...staging, external_apple_enabled: false }, APPLE_ON, { google: GOOGLE })).toEqual(["Sign in with Apple is off"]);
  });
});
