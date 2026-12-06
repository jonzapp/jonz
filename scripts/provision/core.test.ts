import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const core = fileURLToPath(new URL("./core.mjs", import.meta.url));

describe("loadCore", () => {
  // In plain Node, as provision runs it: core's words reach the auth emails
  // through a folder import (./locales) and JSON imported without attributes.
  it("loads the auth emails, words and all, in plain Node", () => {
    const out = execFileSync(
      process.execPath,
      ["--no-warnings", "--input-type=module", "-e", `import { loadCore } from ${JSON.stringify(core)}; const m = await loadCore("auth-email.ts"); console.log(Object.keys(m.authEmailTemplates()).length > 0);`],
      { encoding: "utf8" },
    );
    expect(out.trim()).toBe("true");
  });
});
