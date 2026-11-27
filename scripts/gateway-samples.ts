/**
 * Fase 0: coleta respostas reais do staging da Juntos Se Faz e grava em
 * docs/gateway/samples.md.
 *
 * Por que existe: a documentação do gateway não diz tudo (ids repetem? o `reference`
 * volta? como é o 429?). Em vez de supor, chamamos a API de verdade e guardamos a prova.
 *
 * Segurança: o token é lido do `.env` e NUNCA é impresso. Qualquer ocorrência dele
 * no texto gravado vira "[REDACTED]".
 *
 * Uso: `npm run gateway:samples`
 */
import { existsSync, writeFileSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

const baseUrl = process.env.JUNTOSEFAZ_BASE_URL ?? "https://www.juntosefaz.com.br/gateway/api/v1";
const token = process.env.JUNTOSEFAZ_TOKEN ?? "";
if (!token) {
  process.stderr.write("JUNTOSEFAZ_TOKEN vazio no .env. Nada a fazer.\n");
  process.exit(1);
}

const redact = (text: string) => text.split(token).join("[REDACTED]");
/** Cabeçalhos que interessam para o design (rate limit, tipo de conteúdo). */
const INTERESTING_HEADERS = /^(content-type|ratelimit.*|x-ratelimit.*|retry-after|x-request-id)$/i;

interface Sample {
  title: string;
  method: string;
  path: string;
  body?: unknown;
  authToken?: string;
}

interface Result extends Sample {
  status: number;
  headers: Record<string, string>;
  responseText: string;
  json: unknown;
  ms: number;
}

async function call(sample: Sample): Promise<Result> {
  const started = performance.now();
  const response = await fetch(`${baseUrl}${sample.path}`, {
    method: sample.method,
    headers: {
      Authorization: `Bearer ${sample.authToken ?? token}`,
      "Content-Type": "application/json",
    },
    ...(sample.body !== undefined && { body: JSON.stringify(sample.body) }),
    signal: AbortSignal.timeout(10_000),
  });
  const responseText = await response.text();
  let json: unknown = null;
  try {
    json = JSON.parse(responseText);
  } catch {
    // Resposta não é JSON: fica só o texto.
  }
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    if (INTERESTING_HEADERS.test(key)) headers[key] = value;
  });
  return {
    ...sample,
    status: response.status,
    headers,
    responseText,
    json,
    ms: Math.round(performance.now() - started),
  };
}

function getId(result: Result): string {
  const id = (result.json as { id?: unknown } | null)?.id;
  return typeof id === "string" ? id : "id-desconhecido";
}

const runId = Date.now();
const customer = { name: "Comprador Teste", email: "comprador@exemplo.com" };
const createBody = (suffix: string, extra: Record<string, unknown> = {}) => ({
  amount: 39.9,
  currency: "BRL",
  reference: `fase0-${runId}-${suffix}`,
  method: "pix",
  ...customer,
  description: "E-book Node.js do Zero",
  ...extra,
});

const results: Result[] = [];
const run = async (sample: Sample) => {
  const result = await call(sample);
  results.push(result);
  process.stdout.write(`${result.status}  ${sample.method} ${sample.path}  (${result.ms} ms)\n`);
  return result;
};

const first = await run({
  title: "Criar pagamento Pix",
  method: "POST",
  path: "/payments",
  body: createBody("1"),
});
const second = await run({
  title: "Criar um segundo pagamento (o id muda?)",
  method: "POST",
  path: "/payments",
  body: createBody("2"),
});
const id = getId(first);
await run({ title: "Consultar pagamento por id", method: "GET", path: `/payments/${id}` });
await run({
  title: "Listar por reference",
  method: "GET",
  path: `/payments?reference=fase0-${runId}-1`,
});
await run({
  title: "Aprovar (ação de simulação)",
  method: "POST",
  path: `/payments/${id}/approve`,
  body: { reason: "fase0" },
});
await run({
  title: "Cancelar (ação)",
  method: "POST",
  path: `/payments/${id}/cancel`,
  body: { reason: "fase0" },
});
await run({
  title: "Criar já aprovado (campo status força o resultado)",
  method: "POST",
  path: "/payments",
  body: createBody("3", { status: "approved" }),
});
await run({
  title: "Valor inválido (amount 0)",
  method: "POST",
  path: "/payments",
  body: createBody("4", { amount: 0 }),
});
await run({
  title: "Token errado",
  method: "POST",
  path: "/payments",
  body: createBody("5"),
  authToken: "token-invalido",
});
await run({ title: "Rota inexistente", method: "GET", path: "/nao-existe" });
await run({ title: "Health do gateway", method: "GET", path: "/health" });

const idsDiffer = getId(first) !== getId(second);
const referenceEchoed =
  (first.json as { reference?: unknown } | null)?.reference === `fase0-${runId}-1`;
const hasPixCode = typeof (first.json as { pix_code?: unknown } | null)?.pix_code === "string";

const section = (r: Result) => `## ${r.title}

\`${r.method} ${r.path}\` → **${r.status}** (${r.ms} ms)

${r.body !== undefined ? `Corpo enviado:\n\n\`\`\`json\n${JSON.stringify(r.body, null, 2)}\n\`\`\`\n\n` : ""}Cabeçalhos relevantes: ${
  Object.keys(r.headers).length
    ? Object.entries(r.headers)
        .map(([k, v]) => `\`${k}: ${v}\``)
        .join(", ")
    : "nenhum"
}

Resposta:

\`\`\`json
${r.json !== null ? JSON.stringify(r.json, null, 2) : r.responseText}
\`\`\`
`;

const markdown = `# Respostas reais do staging (Fase 0)

Coletadas em ${new Date().toISOString()} com \`npm run gateway:samples\` (scripts/gateway-samples.ts).
O token foi substituído por \`[REDACTED]\`. Nenhum dado real de pagamento: o staging é simulado.

## Conclusões automáticas

| Pergunta | Resposta |
|---|---|
| O \`id\` muda entre duas criações? | ${idsDiffer ? "sim" : "**não** (mesmo id)"} (\`${getId(first)}\` / \`${getId(second)}\`) |
| O \`reference\` enviado volta na resposta? | ${referenceEchoed ? "sim" : "não"} |
| O \`pix_code\` vem na criação? | ${hasPixCode ? "sim" : "não"} |

${results.map(section).join("\n")}`;

writeFileSync("docs/gateway/samples.md", redact(markdown), "utf8");
process.stdout.write("\ngravado em docs/gateway/samples.md\n");
