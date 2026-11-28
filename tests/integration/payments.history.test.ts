import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildTestApp, createProduct, createUser, loginAgent, prisma } from "./helpers.js";

const app = buildTestApp();
const HISTORY_SIZE = 10;
const BASE_TIME = Date.UTC(2026, 10, 28, 12, 0, 0);

interface HistoryItem {
  id: string;
  [key: string]: unknown;
}

interface HistoryResponse {
  data: HistoryItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

function paymentId(serial: number): string {
  return `00000000-0000-4000-8000-${serial.toString().padStart(12, "0")}`;
}

async function seedHistory() {
  const owner = await createUser({ name: "Dona do histórico" });
  const stranger = await createUser({ name: "Outra conta" });
  const ownerProduct = await createProduct({
    title: "Produto da conta",
    imageUrl: "/img/products/ebook-node-do-zero.webp",
  });
  const strangerProduct = await createProduct({ title: "Segredo de outra conta" });

  for (let serial = 1; serial <= 11; serial += 1) {
    await prisma.payment.create({
      data: {
        id: paymentId(serial),
        userId: owner.id,
        productId: ownerProduct.id,
        customerName: owner.name,
        customerEmail: owner.email,
        amountCents: 1_000 + serial,
        status: serial % 2 === 0 ? "APPROVED" : "PENDING",
        // Os dois mais recentes empatam; o maior id deve vir primeiro.
        createdAt: new Date(BASE_TIME + Math.min(serial, 10) * 60_000),
      },
    });
  }

  await prisma.payment.create({
    data: {
      id: paymentId(100),
      userId: stranger.id,
      productId: strangerProduct.id,
      customerName: stranger.name,
      customerEmail: stranger.email,
      amountCents: 999_999,
      status: "APPROVED",
      createdAt: new Date(BASE_TIME + 60 * 60_000),
    },
  });
  await prisma.payment.create({
    data: {
      id: paymentId(101),
      productId: strangerProduct.id,
      customerName: "Compra legada",
      customerEmail: "legado@example.test",
      amountCents: 50_000,
      status: "PENDING",
      createdAt: new Date(BASE_TIME + 2 * 60 * 60_000),
    },
  });

  return { owner, stranger };
}

describe("histórico de pagamentos", () => {
  it("API pagina 10/1/0 itens, mantém total 11 e filtra dono e legado", async () => {
    const { owner } = await seedHistory();
    const agent = await loginAgent(app, owner);

    const first = await agent.get("/api/v1/payments?page=1");
    const second = await agent.get("/api/v1/payments?page=2");
    const third = await agent.get("/api/v1/payments?page=3");
    const firstBody = first.body as HistoryResponse;
    const secondBody = second.body as HistoryResponse;
    const thirdBody = third.body as HistoryResponse;

    expect(first.status).toBe(200);
    expect(firstBody).toMatchObject({ page: 1, pageSize: HISTORY_SIZE, total: 11, totalPages: 2 });
    expect(firstBody.data).toHaveLength(10);
    expect(firstBody.data.map((payment) => payment.id)).toEqual([
      paymentId(11),
      paymentId(10),
      paymentId(9),
      paymentId(8),
      paymentId(7),
      paymentId(6),
      paymentId(5),
      paymentId(4),
      paymentId(3),
      paymentId(2),
    ]);
    expect(secondBody).toMatchObject({
      page: 2,
      pageSize: HISTORY_SIZE,
      total: 11,
      totalPages: 2,
    });
    expect(secondBody.data.map((payment) => payment.id)).toEqual([paymentId(1)]);
    expect(thirdBody).toMatchObject({
      data: [],
      page: 3,
      pageSize: HISTORY_SIZE,
      total: 11,
      totalPages: 2,
    });
    expect(Object.keys(firstBody.data[0] ?? {}).sort()).toEqual(
      ["amountCents", "createdAt", "currency", "id", "product", "status"].sort(),
    );
    expect(JSON.stringify(firstBody)).not.toMatch(/Segredo de outra conta|999999|50000/);
  });

  it("protege o histórico e valida a página nos dois canais", async () => {
    const visitorApi = await request(app).get("/api/v1/payments");
    const visitorPage = await request(app).get("/minhas-compras?page=2").set("Accept", "text/html");
    const agent = await loginAgent(app);
    const invalidApi = await agent.get("/api/v1/payments?page=0");
    const invalidPage = await agent.get("/minhas-compras?page=abc").set("Accept", "text/html");

    expect(visitorApi.status).toBe(401);
    expect(visitorPage.status).toBe(303);
    expect(visitorPage.headers.location).toBe(
      `/entrar?next=${encodeURIComponent("/minhas-compras?page=2")}`,
    );
    expect(invalidApi.status).toBe(400);
    expect(invalidApi.body.error.code).toBe("validation_error");
    expect(invalidPage.status).toBe(400);
    expect(invalidPage.text).toMatch(/página|dados enviados/i);
  });

  it("página mostra os 10 cards, navegação e uma terceira página vazia recuperável", async () => {
    const { owner } = await seedHistory();
    const agent = await loginAgent(app, owner);

    const first = await agent.get("/minhas-compras").set("Accept", "text/html");
    const beyond = await agent.get("/minhas-compras?page=3").set("Accept", "text/html");

    expect(first.status).toBe(200);
    expect(first.text).toContain("Minhas compras");
    expect(first.text.match(/href="\/pagamentos\//g)).toHaveLength(10);
    expect(first.text).toContain("Produto da conta");
    expect(first.text).toContain("/img/products/ebook-node-do-zero.webp");
    expect(first.text).toContain('href="/minhas-compras?page=2"');
    expect(first.text).not.toContain("Segredo de outra conta");

    expect(beyond.status).toBe(200);
    expect(beyond.text).toMatch(/nenhuma compra nesta página/i);
    expect(beyond.text).toContain('href="/minhas-compras?page=2"');
    expect(beyond.text).toContain('href="/"');
  });

  it("conta sem compras recebe totais zerados e estado vazio", async () => {
    const owner = await createUser();
    const agent = await loginAgent(app, owner);

    const api = await agent.get("/api/v1/payments");
    const page = await agent.get("/minhas-compras").set("Accept", "text/html");

    expect(api.body).toEqual({
      data: [],
      page: 1,
      pageSize: HISTORY_SIZE,
      total: 0,
      totalPages: 0,
    });
    expect(page.status).toBe(200);
    expect(page.text).toMatch(/ainda não fez nenhuma compra/i);
    expect(page.text).toContain('href="/"');
  });
});

describe("linha do tempo do pagamento", () => {
  it("ordena eventos, prioriza criação no empate e não expõe dados internos", async () => {
    const owner = await createUser();
    const product = await createProduct({ title: "Produto com eventos" });
    const payment = await prisma.payment.create({
      data: {
        userId: owner.id,
        productId: product.id,
        customerName: owner.name,
        customerEmail: "segredo-comprador@example.test",
        amountCents: product.priceCents,
        status: "REFUNDED",
        gatewayPaymentId: "gateway_id_interno",
      },
    });
    const tiedAt = new Date(BASE_TIME);
    const laterAt = new Date(BASE_TIME + 60_000);
    await prisma.paymentEvent.createMany({
      data: [
        {
          id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
          paymentId: payment.id,
          fromStatus: null,
          toStatus: "PENDING",
          source: "API",
          payload: { internal: "payload_secreto" },
          createdAt: tiedAt,
        },
        {
          id: "00000000-0000-4000-8000-000000000001",
          paymentId: payment.id,
          fromStatus: "PENDING",
          toStatus: "APPROVED",
          source: "WEBHOOK",
          payload: { internal: "outro_payload" },
          createdAt: tiedAt,
        },
        {
          id: "00000000-0000-4000-8000-000000000002",
          paymentId: payment.id,
          fromStatus: "APPROVED",
          toStatus: "REFUNDED",
          source: "POLL",
          createdAt: laterAt,
        },
      ],
    });
    const agent = await loginAgent(app, owner);

    const api = await agent.get(`/api/v1/payments/${payment.id}`);
    const page = await agent.get(`/pagamentos/${payment.id}`).set("Accept", "text/html");

    expect(api.status).toBe(200);
    expect(api.body.events).toEqual([
      {
        fromStatus: null,
        toStatus: "PENDING",
        source: "API",
        createdAt: tiedAt.toISOString(),
      },
      {
        fromStatus: "PENDING",
        toStatus: "APPROVED",
        source: "WEBHOOK",
        createdAt: tiedAt.toISOString(),
      },
      {
        fromStatus: "APPROVED",
        toStatus: "REFUNDED",
        source: "POLL",
        createdAt: laterAt.toISOString(),
      },
    ]);
    expect(JSON.stringify(api.body)).not.toMatch(
      /payload_secreto|outro_payload|segredo-comprador|gateway_id_interno/,
    );

    expect(page.status).toBe(200);
    const creation = page.text.indexOf("Criação");
    const webhook = page.text.indexOf("Webhook");
    const poll = page.text.indexOf("Consulta");
    expect(creation).toBeGreaterThan(-1);
    expect(creation).toBeLessThan(webhook);
    expect(webhook).toBeLessThan(poll);
    expect(page.text).toContain("Pendente");
    expect(page.text).toContain("Aprovado");
    expect(page.text).toContain("Reembolsado");
  });
});
