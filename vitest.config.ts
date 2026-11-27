import { defineConfig } from "vitest/config";

// Testes em Node, arquivos *.test.ts dentro de tests/.
// NODE_ENV=test faz o env.ts aceitar valores de teste e o logger ficar silencioso.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: { NODE_ENV: "test" },
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/generated/**", "src/server.ts"],
    },
  },
});
