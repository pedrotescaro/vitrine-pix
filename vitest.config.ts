import { defineConfig } from "vitest/config";

/**
 * Três grupos de teste (projetos do Vitest):
 * - unit:        rápidos, sem banco e sem rede (`npm run test:unit`).
 * - integration: app real + banco de teste + gateway falso com nock (`npm run test:integration`).
 *                Roda um arquivo por vez, porque todos limpam o mesmo banco.
 * - smoke:       contra o staging real, só com token (`npm run test:smoke`). Fora do `npm test`.
 *
 * NODE_ENV=test deixa o logger silencioso.
 */
export default defineConfig({
  test: {
    environment: "node",
    env: { NODE_ENV: "test" },
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/generated/**", "src/server.ts"],
    },
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"] },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["tests/integration/global-setup.ts"],
          setupFiles: ["tests/integration/setup.ts"],
          fileParallelism: false,
        },
      },
      {
        extends: true,
        test: { name: "smoke", include: ["tests/smoke/**/*.test.ts"], testTimeout: 20_000 },
      },
    ],
  },
});
