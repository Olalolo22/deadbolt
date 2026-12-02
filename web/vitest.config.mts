import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node",
    // PBKDF2 at 600,000 iterations is slow on purpose; CI runners are slower still
    testTimeout: 30_000,
    include: ["src/**/*.test.ts"],
  },
});
