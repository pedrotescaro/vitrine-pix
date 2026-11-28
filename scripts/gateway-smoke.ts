/**
 * Validação real do gateway Juntos Se Faz (staging): `npm run gateway:smoke`.
 *
 * O que faz:
 *   1. executa ~40 requisições reais contra o staging oficial, só com dados fictícios;
 *   2. compara cada resposta com o que a documentação promete (status HTTP, campos, valores);
 *   3. roda as investigações que afetam a arquitetura (idempotência, persistência etc.);
 *   4. imprime um relatório no terminal e grava os resultados em docs/gateway/TEST_REPORT.md,
 *      entre os marcadores <!-- RESULTADOS:INICIO --> e <!-- RESULTADOS:FIM -->
 *      (a análise escrita à mão no resto do arquivo é preservada);
 *   5. termina com código de saída 1 se algum teste OBRIGATÓRIO falhar.
 *
 * Segurança: o token é lido do ambiente (ou do .env) e nunca é impresso. Qualquer
 * ocorrência dele no texto gerado vira "[REDACTED]"; e-mails são mascarados.
 *
 * O que NÃO dá para provocar com segurança no staging (timeout, queda de conexão, 429,
 * 500, 503) é coberto pelos testes com mock em tests/unit/gateways/juntosefaz.gateway.test.ts,
 * e o relatório deixa isso explícito: mock não conta como teste real do gateway.
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { centsToDecimal } from "../src/lib/money.js";

if (existsSync(".env")) process.loadEnvFile(".env");

const BASE_URL = (
  process.env.JUNTOSEFAZ_BASE_URL ?? "https://www.juntosefaz.com.br/gateway/api/v1"
).replace(/\/+$/, "");
const TOKEN = process.env.JUNTOSEFAZ_TOKEN ?? "";
const REPORT_PATH = "docs/gateway/TEST_REPORT.md";
const START_MARK = "<!-- RESULTADOS:INICIO -->";
const END_MARK = "<!-- RESULTADOS:FIM -->";
/** Pausa entre chamadas: ~40 requisições bem abaixo do limite de 120/min do gateway. */
const PAUSE_MS = 150;
const TIMEOUT_MS = 10_000;

if (!TOKEN) {
  process.stderr.write(
    "JUNTOSEFAZ_TOKEN não definido. Coloque o token no .env (JUNTOSEFAZ_TOKEN=...) " +
      "ou defina a variável só nesta sessão do terminal, sem salvar em arquivo versionado.\n",
  );
  process.exit(2);
}

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

type Outcome = "PASS" | "FAIL" | "BLOCKED" | "SKIPPED";
type Auth = "valid" | "none" | "invalid";

interface HttpResult {
  status: number;
  ms: number;
  json: unknown;
  text: string;
  /** Erro de rede/timeout (sem resposta HTTP). */
  networkError?: string;
}

interface CheckResult {
  id: string;
  group: string;
  name: string;
  method: string;
  path: string;
  sentBody?: string;
  expected: string;
  received: string;
  ms: number | null;
  outcome: Outcome;
  mandatory: boolean;
  notes: string[];
  response: string;
}

interface Finding {
  question: string;
  answer: string;
  evidence: string;
  impact: string;
}

// ---------------------------------------------------------------------------
// HTTP e sanitização
// ---------------------------------------------------------------------------

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function sanitize(text: string): string {
  return text
    .split(TOKEN)
    .join("[REDACTED]")
    .replace(/([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+)/g, "$1***@$2");
}

async function http(
  method: string,
  path: string,
  options: { body?: unknown; rawBody?: string; auth?: Auth } = {},
): Promise<HttpResult> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const auth = options.auth ?? "valid";
  if (auth === "valid") headers.Authorization = `Bearer ${TOKEN}`;
  if (auth === "invalid") headers.Authorization = "Bearer token-invalido-de-teste";

  let body: string | undefined;
  if (options.rawBody !== undefined) body = options.rawBody;
  else if (options.body !== undefined) body = JSON.stringify(options.body);
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const started = performance.now();
  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      ...(body !== undefined && { body }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await response.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      // resposta não-JSON: fica só o texto
    }
    return { status: response.status, ms: Math.round(performance.now() - started), json, text };
  } catch (error) {
    return {
      status: 0,
      ms: Math.round(performance.now() - started),
      json: null,
      text: "",
      networkError: error instanceof Error ? error.name : "erro desconhecido",
    };
  } finally {
    await sleep(PAUSE_MS);
  }
}

const field = (json: unknown, key: string): unknown =>
  typeof json === "object" && json !== null ? (json as Record<string, unknown>)[key] : undefined;

/** Campo de texto da resposta, ou `fallback` se não existir ou não for texto. */
const textField = (json: unknown, key: string, fallback: string): string => {
  const value = field(json, key);
  return typeof value === "string" ? value : fallback;
};

const preview = (result: HttpResult, max = 700): string => {
  const raw = result.json !== null ? JSON.stringify(result.json, null, 2) : result.text;
  const clipped = raw.length > max ? `${raw.slice(0, max)}\n… (${raw.length} caracteres)` : raw;
  return sanitize(clipped);
};

// ---------------------------------------------------------------------------
// Execução das verificações
// ---------------------------------------------------------------------------

const results: CheckResult[] = [];
const findings: Finding[] = [];

interface CheckSpec {
  id: string;
  group: string;
  name: string;
  method: string;
  path: string;
  body?: unknown;
  rawBody?: string;
  /** Texto curto do corpo para o relatório (quando o corpo é grande). */
  bodyLabel?: string;
  auth?: Auth;
  expectStatus: number;
  mandatory?: boolean;
  /** Validações extras da resposta. Devolve a lista de problemas (vazia = ok). */
  validate?: (result: HttpResult) => string[];
  /** Observações que não reprovam (divergências da doc, comportamento curioso). */
  observe?: (result: HttpResult) => string[];
}

async function check(spec: CheckSpec): Promise<HttpResult> {
  const result = await http(spec.method, spec.path, {
    body: spec.body,
    ...(spec.rawBody !== undefined && { rawBody: spec.rawBody }),
    auth: spec.auth ?? "valid",
  });

  const problems: string[] = [];
  if (result.networkError) problems.push(`sem resposta HTTP (${result.networkError})`);
  else if (result.status !== spec.expectStatus) {
    problems.push(`HTTP ${result.status}, esperado ${spec.expectStatus}`);
  }
  if (!result.networkError && spec.validate) problems.push(...spec.validate(result));
  const notes = [
    ...problems,
    ...(spec.observe && !result.networkError ? spec.observe(result) : []),
  ];

  let sentBody: string | undefined;
  if (spec.bodyLabel) sentBody = spec.bodyLabel;
  else if (spec.rawBody !== undefined) sentBody = spec.rawBody;
  else if (spec.body !== undefined) sentBody = sanitize(JSON.stringify(spec.body));

  results.push({
    id: spec.id,
    group: spec.group,
    name: spec.name,
    method: spec.method,
    path: sanitize(spec.path),
    ...(sentBody !== undefined && { sentBody }),
    expected: String(spec.expectStatus),
    received: result.networkError ? `erro de rede (${result.networkError})` : String(result.status),
    ms: result.networkError ? null : result.ms,
    outcome: result.networkError ? "BLOCKED" : problems.length ? "FAIL" : "PASS",
    mandatory: spec.mandatory ?? false,
    notes,
    response: preview(result),
  });
  process.stdout.write(
    `${results.at(-1)?.outcome.padEnd(7)} ${spec.id.padEnd(4)} ${spec.method.padEnd(5)} ${sanitize(spec.path).padEnd(48)} ${result.ms} ms\n`,
  );
  return result;
}

/** Campos que a doc promete na criação de pagamento e de Pix. */
const CREATION_FIELDS = [
  "id",
  "type",
  "status",
  "amount",
  "currency",
  "reference",
  "pix_code",
  "environment",
  "simulated",
  "created_at",
];

const missingFields = (json: unknown, fields: string[]) =>
  fields.filter((key) => field(json, key) === undefined).map((key) => `campo ausente: ${key}`);

const expectStatusField = (expected: string) => (r: HttpResult) =>
  field(r.json, "status") === expected
    ? []
    : [`status "${String(field(r.json, "status"))}", esperado "${expected}"`];

const expectError = (code: string) => (r: HttpResult) =>
  field(r.json, "error") === code
    ? []
    : [`error "${String(field(r.json, "error"))}", esperado "${code}"`];

const isStaging = (r: HttpResult) =>
  field(r.json, "environment") === "staging" && field(r.json, "simulated") === true
    ? []
    : ['esperado environment "staging" e simulated true'];

/** Payload de referência do pedido: valor vem de centavos, como no Vitrine Pix. */
const AMOUNT_CENTS = 3990;
const paymentBody = (extra: Record<string, unknown> = {}) => ({
  amount: centsToDecimal(AMOUNT_CENTS),
  currency: "BRL",
  reference: randomUUID(),
  method: "pix",
  name: "Usuario Teste",
  email: "teste@example.com",
  description: "Produto digital de teste",
  ...extra,
});

async function run() {
  const startedAt = new Date();

  // ---------- 1. Conectividade e autenticação ----------
  await check({
    id: "C1",
    group: "Conectividade",
    name: "GET /health com token",
    method: "GET",
    path: "/health",
    expectStatus: 200,
    mandatory: true,
    validate: (r) => [...expectStatusField("ok")(r), ...isStaging(r)],
  });
  await check({
    id: "C2",
    group: "Conectividade",
    name: "GET /balance com token (saldo simulado)",
    method: "GET",
    path: "/balance",
    expectStatus: 200,
    mandatory: true,
    validate: (r) => [
      ...missingFields(r.json, ["available", "pending", "currency"]),
      ...(field(r.json, "simulated") === true ? [] : ["esperado simulated true"]),
    ],
  });
  await check({
    id: "A1",
    group: "Autenticação",
    name: "GET /health sem token",
    method: "GET",
    path: "/health",
    auth: "none",
    expectStatus: 401,
    mandatory: true,
    validate: expectError("invalid_token"),
  });
  await check({
    id: "A2",
    group: "Autenticação",
    name: "GET /balance sem token",
    method: "GET",
    path: "/balance",
    auth: "none",
    expectStatus: 401,
    mandatory: true,
    validate: expectError("invalid_token"),
  });
  await check({
    id: "A3",
    group: "Autenticação",
    name: "GET /balance com token inválido",
    method: "GET",
    path: "/balance",
    auth: "invalid",
    expectStatus: 401,
    mandatory: true,
    validate: expectError("invalid_token"),
  });

  // ---------- 2. Criação de pagamentos Pix ----------
  const created = await check({
    id: "P1",
    group: "Pagamentos",
    name: "POST /payments (pending, payload de referência)",
    method: "POST",
    path: "/payments",
    body: paymentBody(),
    expectStatus: 201,
    mandatory: true,
    validate: (r) => [
      ...missingFields(r.json, CREATION_FIELDS),
      ...expectStatusField("pending")(r),
      ...isStaging(r),
      ...(field(r.json, "amount") === 39.9 ? [] : ["amount devolvido diferente de 39.9"]),
      ...(String(field(r.json, "pix_code")).startsWith("SIMULATED_PIX_NOT_PAYABLE_")
        ? []
        : ["pix_code não tem o prefixo SIMULATED_PIX_NOT_PAYABLE_"]),
    ],
  });
  const paymentId = textField(created.json, "id", "payments_desconhecido");

  for (const [id, status] of [
    ["P2", "approved"],
    ["P3", "declined"],
    ["P4", "failed"],
  ] as const) {
    await check({
      id,
      group: "Pagamentos",
      name: `POST /payments com status "${status}" (força o resultado)`,
      method: "POST",
      path: "/payments",
      body: paymentBody({ status }),
      expectStatus: 201,
      mandatory: true,
      validate: expectStatusField(status),
    });
  }
  await check({
    id: "P5",
    group: "Pagamentos",
    name: 'POST /payments com status desconhecido "captured"',
    method: "POST",
    path: "/payments",
    body: paymentBody({ status: "captured" }),
    expectStatus: 201,
    validate: expectStatusField("pending"),
    observe: () => ['a doc diz que status fora de approved/declined/failed vira "pending"'],
  });
  await check({
    id: "P6",
    group: "Pagamentos",
    name: "GET /payments (lista)",
    method: "GET",
    path: "/payments",
    expectStatus: 200,
    validate: (r) => (Array.isArray(field(r.json, "data")) ? [] : ["campo data não é lista"]),
  });
  await check({
    id: "P7",
    group: "Pagamentos",
    name: "GET /payments/:id do pagamento criado",
    method: "GET",
    path: `/payments/${paymentId}`,
    expectStatus: 200,
    mandatory: true,
    validate: (r) => (field(r.json, "id") === paymentId ? [] : ["id devolvido diferente"]),
    observe: (r) =>
      field(r.json, "pix_code") === undefined
        ? ["consulta não devolve pix_code, amount nem reference (só id e status)"]
        : [],
  });

  // ---------- 3. Ações de simulação ----------
  const actions: [string, string, string][] = [
    ["S1", "approve", "approved"],
    ["S2", "decline", "declined"],
    ["S3", "cancel", "cancelled"],
    ["S4", "expire", "expired"],
    ["S5", "refund", "refunded"],
    ["S6", "retry", "pending"],
    ["S7", "confirm", "confirmed"],
    ["S8", "capture", "captured"],
  ];
  for (const [id, action, status] of actions) {
    await check({
      id,
      group: "Ações",
      name: `POST /payments/:id/${action}`,
      method: "POST",
      path: `/payments/${paymentId}/${action}`,
      body: { reason: "validacao-fase-0" },
      expectStatus: 200,
      mandatory: ["approve", "cancel", "refund"].includes(action),
      validate: expectStatusField(status),
    });
  }

  // ---------- 4. Recurso /pix e webhooks ----------
  const pix = await check({
    id: "X1",
    group: "Pix",
    name: "POST /pix",
    method: "POST",
    path: "/pix",
    body: paymentBody(),
    expectStatus: 201,
    validate: (r) => [
      ...missingFields(r.json, CREATION_FIELDS),
      ...(String(field(r.json, "pix_code")).startsWith("SIMULATED_PIX_NOT_PAYABLE_pix_")
        ? []
        : ["pix_code fora do formato documentado"]),
    ],
  });
  const pixId = textField(pix.json, "id", "pix_desconhecido");
  await check({
    id: "X2",
    group: "Pix",
    name: "GET /pix/:id",
    method: "GET",
    path: `/pix/${pixId}`,
    expectStatus: 200,
  });
  await check({
    id: "W1",
    group: "Webhooks",
    name: "GET /webhooks",
    method: "GET",
    path: "/webhooks",
    expectStatus: 200,
    observe: () => ["lista demonstrativa; a doc não descreve payload, assinatura nem entrega"],
  });

  // ---------- 5. Testes negativos ----------
  const negatives: CheckSpec[] = [
    {
      id: "N1",
      group: "Erros",
      name: "POST /payments sem token",
      method: "POST",
      path: "/payments",
      body: paymentBody(),
      auth: "none",
      expectStatus: 401,
      mandatory: true,
      validate: expectError("invalid_token"),
    },
    {
      id: "N2",
      group: "Erros",
      name: "POST /payments com token inválido",
      method: "POST",
      path: "/payments",
      body: paymentBody(),
      auth: "invalid",
      expectStatus: 401,
      mandatory: true,
      validate: expectError("invalid_token"),
    },
    {
      id: "N3",
      group: "Erros",
      name: "amount negativo (-10)",
      method: "POST",
      path: "/payments",
      body: paymentBody({ amount: -10 }),
      expectStatus: 422,
      mandatory: true,
      validate: expectError("invalid_amount"),
    },
    {
      id: "N4",
      group: "Erros",
      name: "amount zero",
      method: "POST",
      path: "/payments",
      body: paymentBody({ amount: 0 }),
      expectStatus: 422,
      mandatory: true,
      validate: expectError("invalid_amount"),
    },
    {
      id: "N5",
      group: "Erros",
      name: 'amount como texto ("39.9")',
      method: "POST",
      path: "/payments",
      body: paymentBody({ amount: "39.9" }),
      expectStatus: 422,
      validate: expectError("invalid_amount"),
    },
    {
      id: "N6",
      group: "Erros",
      name: "amount ausente (a doc diz que nenhum campo é obrigatório)",
      method: "POST",
      path: "/payments",
      body: (({ amount: _a, ...rest }) => rest)(paymentBody()),
      expectStatus: 201,
    },
    {
      id: "N7",
      group: "Erros",
      name: "JSON malformado",
      method: "POST",
      path: "/payments",
      rawBody: '{"amount": 39.9,',
      expectStatus: 400,
      mandatory: true,
      validate: expectError("request_error"),
    },
    {
      id: "N8",
      group: "Erros",
      name: "endpoint inexistente",
      method: "GET",
      path: "/rota-que-nao-existe",
      expectStatus: 404,
      mandatory: true,
      validate: expectError("endpoint_not_found"),
    },
    {
      id: "N9",
      group: "Erros",
      name: "campos desconhecidos são ignorados",
      method: "POST",
      path: "/payments",
      body: paymentBody({ campo_inventado: "x", cpf: "000.000.000-00" }),
      expectStatus: 201,
      observe: (r) =>
        field(r.json, "campo_inventado") === undefined
          ? []
          : ["campo desconhecido foi devolvido na resposta"],
    },
    {
      id: "N10",
      group: "Erros",
      name: "corpo acima de 32 KB",
      method: "POST",
      path: "/payments",
      body: paymentBody({ description: "x".repeat(33 * 1024) }),
      bodyLabel: "payload de referência com description de 33 KB",
      expectStatus: 413,
      mandatory: true,
      validate: expectError("request_error"),
    },
  ];
  for (const spec of negatives) await check(spec);

  // ---------- 6. Investigações (afetam a arquitetura) ----------
  const ref = randomUUID();
  const twinA = await http("POST", "/payments", { body: paymentBody({ reference: ref }) });
  const twinB = await http("POST", "/payments", { body: paymentBody({ reference: ref }) });
  const sameRefSameId = field(twinA.json, "id") === field(twinB.json, "id");
  findings.push({
    question: "1 e 2. Mesma referência devolve o mesmo pagamento (idempotência)?",
    answer: sameRefSameId ? "Sim" : "Não: cada POST cria um id novo, mesmo com reference igual",
    evidence: `reference ${ref} → ${String(field(twinA.json, "id"))} e ${String(field(twinB.json, "id"))} (HTTP ${twinA.status}/${twinB.status})`,
    impact:
      "Sem idempotência no gateway: a proteção contra cobrança duplicada fica no nosso banco (Payment.id como reference) e o timeout não é repetido.",
  });

  const approve = await http("POST", `/payments/${paymentId}/approve`, {
    body: { reason: "persistencia" },
  });
  const afterApprove = await http("GET", `/payments/${paymentId}`);
  findings.push({
    question: "3. Depois de aprovar, a consulta devolve o status aprovado (persistência)?",
    answer:
      field(afterApprove.json, "status") === "approved"
        ? "Sim"
        : `Não: a consulta devolve "${String(field(afterApprove.json, "status"))}"`,
    evidence: `approve → "${String(field(approve.json, "status"))}"; GET logo depois → "${String(field(afterApprove.json, "status"))}"`,
    impact:
      "Um HTTP 200 da ação não significa estado salvo. O nosso banco é a fonte da verdade do status.",
  });

  const fake = await http("GET", "/payments/payments_id_que_nunca_existiu");
  findings.push({
    question: "4. Um id inventado devolve 404?",
    answer: fake.status === 404 ? "Sim" : `Não: HTTP ${fake.status} com dados demonstrativos`,
    evidence: `GET /payments/payments_id_que_nunca_existiu → HTTP ${fake.status}, status "${String(field(fake.json, "status"))}"`,
    impact:
      "A consulta não prova que o pagamento existe. Reconciliação (refresh) só pode aplicar transições válidas e nunca apagar dados nossos.",
  });

  const filterRef = randomUUID();
  const listed = await http("GET", `/payments?reference=${filterRef}`);
  const data = field(listed.json, "data");
  const firstId = Array.isArray(data) ? String(field(data[0], "id")) : "-";
  findings.push({
    question: "5. A consulta por reference filtra resultados reais?",
    answer:
      firstId === "payments_demo"
        ? 'Não: devolve sempre o registro demonstrativo "payments_demo"'
        : `Resposta: ${firstId}`,
    evidence: `GET /payments?reference=${filterRef} (nunca criado) → ${Array.isArray(data) ? data.length : 0} item(ns), id ${firstId}`,
    impact:
      "Não dá para recuperar um pagamento pelo reference no gateway. O id do gateway fica salvo no nosso banco.",
  });

  const chain: string[] = [];
  for (const action of ["approve", "decline", "refund", "retry"]) {
    const r = await http("POST", `/payments/${paymentId}/${action}`, {
      body: { reason: "contraditorio" },
    });
    chain.push(`${action} → ${r.status} "${String(field(r.json, "status"))}"`);
  }
  findings.push({
    question:
      "6. O gateway recusa transições contraditórias (aprovar, depois recusar, reembolsar, voltar a pendente)?",
    answer: chain.every((step) => step.includes("→ 200"))
      ? "Não: todas são aceitas com HTTP 200"
      : "Algumas foram recusadas",
    evidence: chain.join("; "),
    impact:
      "A máquina de estados precisa ficar no nosso back-end (status-machine.ts), que rejeita essas transições com 409.",
  });

  findings.push({
    question: "7. Existe assinatura e entrega de webhooks documentada?",
    answer:
      "Não: /webhooks é um CRUD simulado; não há payload, cabeçalho de assinatura nem entrega de eventos na doc",
    evidence:
      "GET /webhooks (W1) devolve lista demonstrativa; doc consultada em https://www.juntosefaz.com.br/gateway/docs",
    impact:
      "O webhook do Vitrine Pix (HMAC SHA-256 em x-signature, corpo bruto) é contrato interno do projeto, demonstrado por script local. Não é funcionalidade confirmada do gateway.",
  });

  const pixCode = String(field(created.json, "pix_code"));
  findings.push({
    question: "8. O código Pix é apenas demonstrativo?",
    answer: pixCode.startsWith("SIMULATED_PIX_NOT_PAYABLE_")
      ? "Sim: prefixo SIMULATED_PIX_NOT_PAYABLE_ seguido do id; não é um BR Code (EMV) pagável"
      : "Formato inesperado",
    evidence: sanitize(pixCode),
    impact:
      "Não há como pagar de verdade: o simulador (ENABLE_SIMULATOR) é necessário para demonstrar aprovação.",
  });

  findings.push({
    question: "9. Diferença entre /payments e /pix?",
    answer:
      "Mesmo formato de resposta; muda o prefixo do id (payments_ / pix_) e do pix_code. /pix sempre devolve pix_code; /payments devolve quando method é pix",
    evidence: `POST /payments → id ${paymentId}; POST /pix → id ${pixId}`,
    impact:
      "Usamos /payments com method pix: um recurso só para criar, consultar e aplicar ações (cancel, refund).",
  });

  writeReport(startedAt);
}

// ---------------------------------------------------------------------------
// Relatório
// ---------------------------------------------------------------------------

function diagnostics() {
  const by = (id: string) => results.find((r) => r.id === id);
  const all = (...ids: string[]) => ids.every((id) => by(id)?.outcome === "PASS");
  const finding = (n: string) => findings.find((f) => f.question.startsWith(n));

  return [
    [
      "Conectividade da API",
      all("C1", "C2") ? "✅ Operacional" : "❌ Falhou",
      `/health e /balance responderam 200 (staging, simulated)`,
    ],
    [
      "Autenticação Bearer",
      all("A1", "A2", "A3", "N1", "N2") ? "✅ Operacional" : "❌ Falhou",
      "token válido aceito; ausente e inválido → 401 invalid_token",
    ],
    [
      "Criação de pagamento",
      all("P1", "P2", "P3", "P4") ? "✅ Operacional" : "❌ Falhou",
      "201 com todos os campos; status forçado funciona",
    ],
    [
      "Geração de Pix",
      all("P1", "X1") ? "✅ Simulada" : "❌ Falhou",
      "pix_code SIMULATED_PIX_NOT_PAYABLE_ (não pagável)",
    ],
    ["Aprovação de pagamento", all("S1") ? "✅ Simulada" : "❌ Falhou", "approve → approved"],
    ["Cancelamento", all("S3") ? "✅ Simulado" : "❌ Falhou", "cancel → cancelled"],
    ["Reembolso", all("S5") ? "✅ Simulado" : "❌ Falhou", "refund → refunded"],
    [
      "Idempotência",
      finding("1 e 2")?.answer.startsWith("Não") ? "⚠️ Ausente no gateway" : "✅ Presente",
      "tratada no nosso banco (reference = Payment.id)",
    ],
    [
      "Persistência de status",
      finding("3.")?.answer.startsWith("Não") ? "⚠️ Não persiste" : "✅ Persiste",
      "banco do Vitrine Pix é a fonte da verdade",
    ],
    [
      "Tratamento de erros",
      results.filter((r) => r.group === "Erros" && r.mandatory).every((r) => r.outcome === "PASS")
        ? "✅ Conforme a doc"
        : "❌ Divergente",
      "400, 401, 404, 413 e 422 reais; 429/500/503/timeout via mock",
    ],
    [
      "Webhooks",
      "⚠️ Não suportado",
      "sem entrega nem assinatura documentadas; contrato interno HMAC",
    ],
  ];
}

function writeReport(startedAt: Date) {
  const count = (outcome: Outcome) => results.filter((r) => r.outcome === outcome).length;
  const mandatoryFailures = results.filter((r) => r.mandatory && r.outcome !== "PASS");
  const times = results.flatMap((r) => (r.ms === null ? [] : [r.ms])).sort((a, b) => a - b);
  const pct = (p: number) =>
    times[Math.min(times.length - 1, Math.floor((p / 100) * times.length))] ?? 0;
  const overall =
    mandatoryFailures.length === 0
      ? "✅ Operacional, com as limitações de staging abaixo"
      : "❌ Com falhas obrigatórias";

  const md = `${START_MARK}

_Gerado por \`npm run gateway:smoke\` em ${startedAt.toISOString()}. Não edite à mão: rode o comando de novo._

**Ambiente:** staging oficial (\`${BASE_URL}\`), dados fictícios, token lido do ambiente e nunca impresso.

### Vitrine Pix · Gateway Diagnostics

| Gateway | Ambiente |
|---|---|
| Juntos Se Faz | Staging (operações simuladas) |

| Verificação | Resultado | Evidência |
|---|---|---|
${diagnostics()
  .map(([a, b, c]) => `| ${a} | ${b} | ${c} |`)
  .join("\n")}
| **Diagnóstico geral** | **${overall}** | ${results.length} testes reais |

### Totais (requisições reais)

| Executados | PASS | FAIL | BLOCKED | SKIPPED | Obrigatórios com falha |
|---|---|---|---|---|---|
| ${results.length} | ${count("PASS")} | ${count("FAIL")} | ${count("BLOCKED")} | ${count("SKIPPED")} | ${mandatoryFailures.length} |

Tempo de resposta: mínimo ${times[0] ?? 0} ms · mediana ${pct(50)} ms · p95 ${pct(95)} ms · máximo ${times.at(-1) ?? 0} ms (inclui a latência da rede local).

### Resultados individuais

| # | Grupo | Teste | Esperado | Recebido | Tempo | Resultado | Observações |
|---|---|---|---|---|---|---|---|
${results.map((r) => `| ${r.id} | ${r.group} | ${r.mandatory ? "**" : ""}${r.name}${r.mandatory ? "**" : ""} | ${r.expected} | ${r.received} | ${r.ms ?? "-"} ms | ${r.outcome} | ${r.notes.join("; ").replace(/\|/g, "\\|") || "-"} |`).join("\n")}

Em **negrito**: testes obrigatórios (falha deles faz o comando sair com código 1).

### Investigações do sandbox

| Pergunta | Resposta | Evidência | Impacto no Vitrine Pix |
|---|---|---|---|
${findings.map((f) => `| ${f.question} | ${f.answer} | ${f.evidence.replace(/\|/g, "\\|")} | ${f.impact} |`).join("\n")}

### Respostas sanitizadas

${results.map((r) => `<details><summary>${r.id} · ${r.method} ${r.path} → ${r.received}</summary>\n\n${r.sentBody ? `Enviado:\n\n\`\`\`json\n${r.sentBody.length > 400 ? `${r.sentBody.slice(0, 400)}…` : r.sentBody}\n\`\`\`\n\n` : ""}Recebido:\n\n\`\`\`json\n${r.response}\n\`\`\`\n\n</details>`).join("\n\n")}

${END_MARK}`;

  const current = existsSync(REPORT_PATH) ? readFileSync(REPORT_PATH, "utf8") : "";
  const start = current.indexOf(START_MARK);
  const end = current.indexOf(END_MARK);
  const next =
    start >= 0 && end > start
      ? current.slice(0, start) + md + current.slice(end + END_MARK.length)
      : `${current}\n\n## Resultados das requisições reais\n\n${md}\n`;
  writeFileSync(REPORT_PATH, sanitize(next), "utf8");

  process.stdout.write(
    `\n${results.length} testes · ${count("PASS")} PASS · ${count("FAIL")} FAIL · ${count("BLOCKED")} BLOCKED\n` +
      `Diagnóstico: ${overall}\nRelatório: ${REPORT_PATH}\n`,
  );
  for (const failure of mandatoryFailures) {
    process.stdout.write(
      `  obrigatório com falha: ${failure.id} ${failure.name} (${failure.notes.join("; ")})\n`,
    );
  }
  process.exitCode = mandatoryFailures.length ? 1 : 0;
}

await run();
