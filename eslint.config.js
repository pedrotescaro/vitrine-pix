// ESLint em "flat config" (formato padrão desde o ESLint 9).
// Regras de tipo do typescript-eslint pegam bugs reais, como promise sem await.
// eslint-config-prettier desliga as regras de estilo: quem formata é o Prettier.
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist/",
      "coverage/",
      "node_modules/",
      "src/generated/",
      ".specify/",
      ".agents/",
      ".claude/",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: {
        projectService: { allowDefaultProject: ["*.js", "src/public/js/*.js"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Variáveis com _ na frente são ignoradas de propósito (ex.: `next` do Express).
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": "error",
      eqeqeq: ["error", "always"],
      "no-console": "error",
    },
  },
  {
    // Scripts do navegador (Fase 3): globais do browser, sem regras que exigem tipos.
    files: ["src/public/js/**/*.js"],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // Nos testes, `res.body` do Supertest é `any` por natureza; o `expect` já valida o formato.
    files: ["tests/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
    },
  },
  {
    files: ["*.config.js", "*.config.ts"],
    ...tseslint.configs.disableTypeChecked,
  },
  prettier,
);
