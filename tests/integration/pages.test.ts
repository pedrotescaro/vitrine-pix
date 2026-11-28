import nock from "nock";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  buildTestApp,
  createProduct,
  createUser,
  GATEWAY_ORIGIN,
  gatewayCreatedResponse,
  getCsrfToken,
  loginAgent,
  prisma,
  readCsrfToken,
} from "./helpers.js";

/**
 * Páginas EJS (contracts/pages.md). As requisições mandam `Accept: text/html`,
 * como um navegador, para o app responder com HTML.
 */
const app = buildTestApp();
type Agent = ReturnType<typeof request.agent>;
const html = (path: string, agent = request.agent(app)) =>
  agent.get(path).set("Accept", "text/html");
/** O Intl usa espaço não separável em "R$ 39,90"; normalizamos para comparar. */
const normalize = (text: string) => text.replace(/\s/g, " ");

async function submitPurchase(
  slug: string,
  form: Record<string, string>,
  agent: Agent,
  csrfToken: string | null | undefined = undefined,
) {
  const body = { ...form };
  if (csrfToken !== null) body._csrf = csrfToken ?? (await getCsrfToken(agent, "/"));

  return agent.post(`/produtos/${slug}/comprar`).set("Accept", "text/html").type("form").send(body);
}

function mockGatewayCreate(status = "pending") {
  return nock(GATEWAY_ORIGIN)
    .post("/api/v1/payments")
    .reply(201, gatewayCreatedResponse("reference-qualquer", status));
}

describe("GET / (vitrine)", () => {
  it("lista os produtos ativos com preço em reais e link para o detalhe", async () => {
    const product = await createProduct({ title: "E-book Teste", priceCents: 3990 });
    await createProduct({ title: "Produto Escondido", active: false });

    const res = await html("/");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/html/);
    expect(res.text).toContain("E-book Teste");
    expect(normalize(res.text)).toContain("R$ 39,90");
    expect(res.text).toContain(`href="/produtos/${product.slug}"`);
    expect(res.text).not.toContain("Produto Escondido");
  });

  it("mostra a imagem do produto com texto alternativo, ou um placeholder sem imagem", async () => {
    await createProduct({ title: "Com Imagem", imageUrl: "/img/products/ebook-node-do-zero.webp" });
    await createProduct({ title: "Sem Imagem" });

    const res = await html("/");

    expect(res.text).toMatch(
      /<img[^>]+src="\/img\/products\/ebook-node-do-zero\.webp"[^>]+alt="Com Imagem"/,
    );
    expect(res.text).toContain('class="product-image product-image--placeholder"');
  });

  it("busca na vitrine: mostra só o que combina e diz quantos resultados", async () => {
    await createProduct({ title: "E-book Node.js" });
    await createProduct({ title: "Curso de SQL" });

    const res = await html("/?q=node");

    expect(res.status).toBe(200);
    expect(res.text).toContain("E-book Node.js");
    expect(res.text).not.toContain("Curso de SQL");
    expect(res.text).toMatch(/1 resultado para/);
    expect(res.text).toContain('value="node"'); // o termo continua no campo de busca
  });

  it("busca sem resultado: mensagem e link para ver todos", async () => {
    await createProduct({ title: "E-book Node.js" });

    const res = await html("/?q=inexistente");

    expect(res.status).toBe(200);
    expect(res.text).toContain("Nenhum produto encontrado");
    expect(res.text).toContain('href="/"');
  });

  it("busca escapa o termo digitado (sem XSS)", async () => {
    const res = await html(`/?q=${encodeURIComponent("<script>x</script>")}`);

    expect(res.text).not.toContain("<script>x</script>");
    expect(res.text).toContain("&lt;script&gt;");
  });

  it("mostra um aviso quando não há produtos", async () => {
    const res = await html("/");

    expect(res.status).toBe(200);
    expect(res.text).toContain("Nenhum produto disponível");
  });
});

describe("GET /produtos/:slug (detalhe e formulário)", () => {
  it("convida o visitante a entrar e não expõe o formulário de compra", async () => {
    const product = await createProduct({ title: "Curso Teste", priceCents: 9700 });

    const res = await html(`/produtos/${product.slug}?origem=vitrine`);

    expect(res.status).toBe(200);
    expect(res.text).toContain("Entre para comprar");
    expect(res.text).toContain(
      `/entrar?next=${encodeURIComponent(`/produtos/${product.slug}?origem=vitrine`)}`,
    );
    expect(res.text).not.toContain(`action="/produtos/${product.slug}/comprar"`);
    expect(res.text).not.toContain('name="_csrf"');
  });

  it("volta do login ao mesmo produto e preenche nome e e-mail editáveis", async () => {
    const product = await createProduct();
    const user = await createUser({ name: "Maria Compradora", email: "maria@example.test" });
    const visitor = request.agent(app);
    const returnPath = `/produtos/${product.slug}?origem=vitrine`;
    const loginPage = await visitor
      .get(`/entrar?next=${encodeURIComponent(returnPath)}`)
      .expect(200);

    const login = await visitor
      .post("/entrar")
      .type("form")
      .send({
        email: user.email,
        password: "SenhaFicticia123",
        next: returnPath,
        _csrf: readCsrfToken(loginPage.text),
      });

    expect(login.status).toBe(303);
    expect(login.headers.location).toBe(returnPath);

    const productPage = await html(returnPath, visitor);
    expect(productPage.text).toContain('value="Maria Compradora"');
    expect(productPage.text).toContain('value="maria@example.test"');
    expect(productPage.text).toMatch(/name="customerName"[^>]*value="Maria Compradora"/);
    expect(productPage.text).toMatch(/name="customerEmail"[^>]*value="maria@example\.test"/);
  });

  it("mostra o produto e o formulário autenticado com validação no HTML", async () => {
    const product = await createProduct({ title: "Curso Teste", priceCents: 9700 });
    const agent = await loginAgent(app);

    const res = await html(`/produtos/${product.slug}`, agent);

    expect(res.status).toBe(200);
    expect(res.text).toContain("Curso Teste");
    expect(normalize(res.text)).toContain("R$ 97,00");
    expect(res.text).toContain(`action="/produtos/${product.slug}/comprar"`);
    expect(res.text).toMatch(/name="customerName"[^>]*required/);
    expect(res.text).toMatch(
      /type="email"[^>]*name="customerEmail"|name="customerEmail"[^>]*type="email"/,
    );
    // O formulário NÃO tem campo de produto nem de valor: o servidor descobre pelo slug.
    expect(res.text).not.toContain('name="productId"');
    expect(res.text).not.toContain('name="amount');
    expect(res.text).toContain('name="_csrf"');
  });

  it("produto inexistente ou inativo: página 404 amigável", async () => {
    const inactive = await createProduct({ active: false });

    for (const slug of ["nao-existe", inactive.slug]) {
      const res = await html(`/produtos/${slug}`);
      expect(res.status).toBe(404);
      expect(res.headers["content-type"]).toMatch(/text\/html/);
      expect(res.text).toContain("Produto indisponível");
    }
  });
});

describe("POST /produtos/:slug/comprar", () => {
  it("redireciona visitante para entrar pelo GET do produto, sem criar pagamento", async () => {
    const product = await createProduct();

    const res = await request(app)
      .post(`/produtos/${product.slug}/comprar`)
      .set("Accept", "text/html")
      .type("form")
      .send({ customerName: "Fulano", customerEmail: "fulano@example.test" });

    expect(res.status).toBe(303);
    expect(res.headers.location).toBe(
      `/entrar?next=${encodeURIComponent(`/produtos/${product.slug}`)}`,
    );
    expect(await prisma.payment.count()).toBe(0);
  });

  it.each([
    ["ausente", null],
    ["inválido", "token-invalido"],
  ])("rejeita token CSRF %s", async (_label, token) => {
    const product = await createProduct();
    const agent = await loginAgent(app);

    const res = await submitPurchase(
      product.slug,
      { customerName: "Fulano", customerEmail: "fulano@example.test" },
      agent,
      token,
    );

    expect(res.status).toBe(403);
    expect(res.text).toMatch(/sessão|formulário/i);
    expect(await prisma.payment.count()).toBe(0);
  });

  it("cria o pagamento e redireciona (303) para a página de status", async () => {
    const product = await createProduct({ priceCents: 2900 });
    const owner = await createUser();
    const otherUser = await createUser();
    const agent = await loginAgent(app, owner);
    mockGatewayCreate();

    const res = await submitPurchase(
      product.slug,
      {
        customerName: "Fulano de Tal",
        customerEmail: "fulano@exemplo.com",
        amountCents: "1", // ⚠️ tentativa de manipular o preço: deve ser ignorada
        userId: otherUser.id,
      },
      agent,
    );

    expect(res.status).toBe(303);
    expect(res.headers.location).toMatch(/^\/pagamentos\/[0-9a-f-]{36}$/);

    const payment = await prisma.payment.findFirstOrThrow({ where: { productId: product.id } });
    expect(payment.amountCents).toBe(2900);
    expect(payment.userId).toBe(owner.id);
    expect(res.headers.location).toBe(`/pagamentos/${payment.id}`);
  });

  it("erro de validação: 422, mensagens ao lado dos campos e valores preservados", async () => {
    const product = await createProduct();
    const agent = await loginAgent(app);

    const res = await submitPurchase(
      product.slug,
      {
        customerName: "Fulano de Tal",
        customerEmail: "nao-e-email",
      },
      agent,
    );

    expect(res.status).toBe(422);
    expect(res.text).toContain("E-mail inválido.");
    expect(res.text).toContain('value="Fulano de Tal"');
    expect(res.text).toContain('value="nao-e-email"');
    expect(res.text).toMatch(/aria-invalid="true"/);
    expect(await prisma.payment.count()).toBe(0);
  });

  it("escapa o que o usuário digitou (sem XSS ao re-renderizar)", async () => {
    const product = await createProduct();
    const agent = await loginAgent(app);

    const res = await submitPurchase(
      product.slug,
      {
        customerName: '<script>alert("xss")</script>',
        customerEmail: "invalido",
      },
      agent,
    );

    expect(res.status).toBe(422);
    expect(res.text).not.toContain('<script>alert("xss")</script>');
    expect(res.text).toContain("&lt;script&gt;");
  });

  it("falha do gateway: aviso geral com link para o pagamento que falhou", async () => {
    const product = await createProduct();
    const agent = await loginAgent(app);
    nock(GATEWAY_ORIGIN).post("/api/v1/payments").reply(401, { error: "invalid_token" });

    const res = await submitPurchase(
      product.slug,
      {
        customerName: "Fulano de Tal",
        customerEmail: "fulano@exemplo.com",
      },
      agent,
    );

    const payment = await prisma.payment.findFirstOrThrow({ where: { productId: product.id } });
    expect(res.status).toBe(502);
    expect(res.text).toContain("Não foi possível gerar a cobrança agora");
    expect(res.text).toContain(`href="/pagamentos/${payment.id}"`);
    expect(res.text).toContain('value="Fulano de Tal"');
    expect((await html(`/pagamentos/${payment.id}`, agent)).status).toBe(200);
  });

  it("produto inexistente: 404 sem criar pagamento", async () => {
    const agent = await loginAgent(app);
    const res = await submitPurchase(
      "nao-existe",
      {
        customerName: "Fulano de Tal",
        customerEmail: "fulano@exemplo.com",
      },
      agent,
    );

    expect(res.status).toBe(404);
    expect(await prisma.payment.count()).toBe(0);
  });
});

describe("GET /pagamentos/:id (status)", () => {
  async function createPayment(
    status: "PENDING" | "APPROVED" | "FAILED",
    userId?: string,
    failureReason?: string,
  ) {
    const product = await createProduct({ title: "Template Teste", priceCents: 1990 });
    return prisma.payment.create({
      data: {
        productId: product.id,
        customerName: "Fulano de Tal",
        customerEmail: "fulano@exemplo.com",
        amountCents: product.priceCents,
        status,
        ...(userId && { userId }),
        ...(failureReason && { failureReason }),
        pixCode: status === "FAILED" ? null : "SIMULATED_PIX_NOT_PAYABLE_payments_abc",
      },
    });
  }

  it("redireciona visitante para entrar e voltar ao pagamento", async () => {
    const owner = await createUser();
    const payment = await createPayment("PENDING", owner.id);

    const res = await html(`/pagamentos/${payment.id}?origem=checkout`);

    expect(res.status).toBe(303);
    expect(res.headers.location).toBe(
      `/entrar?next=${encodeURIComponent(`/pagamentos/${payment.id}?origem=checkout`)}`,
    );
  });

  it("pendente: mostra produto, valor, código Pix com botão copiar e status em texto", async () => {
    const owner = await createUser();
    const payment = await createPayment("PENDING", owner.id);
    const agent = await loginAgent(app, owner);

    const res = await html(`/pagamentos/${payment.id}`, agent);

    expect(res.status).toBe(200);
    expect(res.text).toContain("Template Teste");
    expect(normalize(res.text)).toContain("R$ 19,90");
    expect(res.text).toContain("SIMULATED_PIX_NOT_PAYABLE_payments_abc");
    expect(res.text).toContain("Copiar código Pix");
    expect(res.text).toContain("Pendente");
    // Dados para o script de atualização automática.
    expect(res.text).toContain(`data-payment-id="${payment.id}"`);
    expect(res.text).toContain('data-settled="false"');
    expect(res.text).toMatch(/src="\/js\/payment-status\.js\?v=[a-z0-9]+"/);
    // E-mail do comprador não aparece na página.
    expect(res.text).not.toContain("fulano@exemplo.com");
  });

  it("aprovado: status final da compra, sem código Pix para pagar", async () => {
    const owner = await createUser();
    const payment = await createPayment("APPROVED", owner.id);
    const agent = await loginAgent(app, owner);

    const res = await html(`/pagamentos/${payment.id}`, agent);

    expect(res.text).toContain("Aprovado");
    expect(res.text).toContain('data-settled="true"');
    expect(res.text).not.toContain("Copiar código Pix");
  });

  it("falhou: explica o motivo e oferece tentar de novo", async () => {
    const owner = await createUser();
    const payment = await createPayment("FAILED", owner.id, "gateway_timeout");
    const agent = await loginAgent(app, owner);

    const res = await html(`/pagamentos/${payment.id}`, agent);

    expect(res.text).toContain("Falhou");
    expect(res.text).toMatch(/demorou/i);
    expect(res.text).toContain("Tentar novamente");
  });

  it("devolve 404 para pagamento de outra conta e pagamento legado", async () => {
    const owner = await createUser();
    const stranger = await createUser();
    const ownedPayment = await createPayment("PENDING", owner.id);
    const legacyPayment = await createPayment("PENDING");
    const agent = await loginAgent(app, stranger);

    for (const id of [ownedPayment.id, legacyPayment.id]) {
      const res = await html(`/pagamentos/${id}`, agent);
      expect(res.status).toBe(404);
      expect(res.text).toContain("Pagamento não encontrado");
    }
  });

  it.each(["3f1c2a9e-7b4d-4c1e-9a2f-1d2e3f4a5b6c", "123"])(
    "pagamento inexistente ou id inválido (%s): página 404",
    async (id) => {
      const agent = await loginAgent(app);
      const res = await html(`/pagamentos/${id}`, agent);

      expect(res.status).toBe(404);
      expect(res.headers["content-type"]).toMatch(/text\/html/);
      expect(res.text).toContain("Pagamento não encontrado");
    },
  );
});

describe("página de erro e 404", () => {
  it("rota inexistente pedida pelo navegador recebe página HTML", async () => {
    const res = await html("/nao-existe");

    expect(res.status).toBe(404);
    expect(res.headers["content-type"]).toMatch(/text\/html/);
    expect(res.text).toContain("Página não encontrada");
    expect(res.text).toContain('href="/"');
  });

  it("a API continua respondendo JSON", async () => {
    const res = await request(app).get("/api/v1/nao-existe").set("Accept", "text/html");

    expect(res.status).toBe(404);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
  });
});

describe("rate limit da compra", () => {
  const limited = buildTestApp({ paymentRateLimit: { windowMs: 60_000, limit: 2 } });

  it("API: a partir do limite responde 429 no formato padrão", async () => {
    const agent = await loginAgent(limited);
    const send = () => agent.post("/api/v1/payments").send({});

    expect((await send()).status).toBe(400); // conta, mas é inválido
    expect((await send()).status).toBe(400);
    const blocked = await send();

    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("too_many_requests");
    expect(blocked.headers["ratelimit-policy"]).toBeDefined();
  });

  it("página: a partir do limite mostra a página de erro 429", async () => {
    const product = await createProduct();
    const page = buildTestApp({ paymentRateLimit: { windowMs: 60_000, limit: 1 } });
    const agent = await loginAgent(page);
    const form = { customerName: "Fulano", customerEmail: "x" };

    await submitPurchase(product.slug, form, agent);
    const blocked = await submitPurchase(product.slug, form, agent);

    expect(blocked.status).toBe(429);
    expect(blocked.headers["content-type"]).toMatch(/text\/html/);
    expect(blocked.text).toMatch(/muitas tentativas/i);
  });
});
