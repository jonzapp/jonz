import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// `@/x` → apps/site/x, matching tsconfig's paths. Pure helpers only: no
// network, no clock.
export default defineConfig({
  resolve: { alias: [{ find: /^@\//, replacement: fileURLToPath(new URL("./", import.meta.url)) }] },
  test: { environment: "node", include: ["tests/unit/**/*.test.ts"], testTimeout: 5_000 },
});
