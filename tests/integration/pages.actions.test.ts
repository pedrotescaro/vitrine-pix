/**
 * Formulários da página do pagamento: atualizar status e cancelar (POST → 303 → GET).
 * O modo demonstração tem a própria seção no fim do arquivo.
 */
import nock from "nock";
import { describe, expect, it } from "vitest";
import {
  GATEWAY_ORIGIN,
  buildTestApp,
  createStoredPayment,
  createUser,
  getCsrfToken,
  loginAgent,
  mockGatewayAction,
  mockGatewayGet,
  prisma,
} from "./helpers.js";

const app = buildTestApp();

async function ownedPage(status: "PENDING" | "APPROVED" | "EXPIRED" = "PENDING") {
  const owner = await createUser();
  const payment = await createStoredPayment({ userId: owner.id, status });
  const agent = await loginAgent(app, owner);
  const csrf = await getCsrfToken(agent, `/pagamentos/${payment.id}`);
  return { owner, payment, agent, csrf };
}

describe("ações visíveis na página do pagamento", () => {
  it("pendente: mostra atualizar e cancelar, sem o modo demonstração", async () => {
    const { payment, agent } = await ownedPage();

    const res = await agent.get(`/pagamentos/${payment.id}`).expect(200);

    expect(res.text).toContain(`action="/pagamentos/${payment.id}/atualizar"`);
    expect(res.text).toContain(`action="/pagamentos/${payment.id}/cancelar"`);
    expect(res.text).not.toContain(`/pagamentos/${payment.id}/simular`);
    expect(res.text).toContain("Confirmar cancelamento");
  });

  it("aprovado: mostra só atualizar; expirado: nenhuma ação", async () => {
    const approved = await ownedPage("APPROVED");
    const approvedPage = await approved.agent.get(`/pagamentos/${approved.payment.id}`);
    expect(approvedPage.text).toContain("/atualizar");
    expect(approvedPage.text).not.toContain("/cancelar");

    const expired = await ownedPage("EXPIRED");
    const expiredPage = await expired.agent.get(`/pagamentos/${expired.payment.id}`);
    expect(expiredPage.text).not.toContain("/atualizar");
    expect(expiredPage.text).not.toContain("/cancelar");
  });

  it("sem id do gateway não oferece atualizar", async () => {
    const owner = await createUser();
    const payment = await createStoredPayment({ userId: owner.id, gatewayPaymentId: null });
    const agent = await loginAgent(app, owner);

    const res = await agent.get(`/pagamentos/${payment.id}`);

    expect(res.text).not.toContain("/atualizar");
  });
});

describe("POST /pagamentos/:id/atualizar", () => {
  it("consulta, redireciona 303 e mostra o aviso acessível", async () => {
    const { payment, agent, csrf } = await ownedPage();
    mockGatewayGet("payments_abc", "approved");

    const res = await agent
      .post(`/pagamentos/${payment.id}/atualizar`)
      .type("form")
      .send({ _csrf: csrf });

    expect(res.status).toBe(303);
    expect(res.headers.location).toBe(`/pagamentos/${payment.id}?aviso=status-atualizado`);
    const page = await agent.get(res.headers.location as string);
    expect(page.text).toContain("Aprovado");
    expect(page.text).toMatch(/role="status"[^>]*tabindex="-1"/);
    expect(page.text).toContain("o status foi atualizado");
  });

  it("mesmo estado: aviso de status confirmado e nenhum evento novo", async () => {
    const { payment, agent, csrf } = await ownedPage();
    mockGatewayGet("payments_abc", "pending");

    const res = await agent
      .post(`/pagamentos/${payment.id}/atualizar`)
      .type("form")
      .send({ _csrf: csrf });

    expect(res.headers.location).toBe(`/pagamentos/${payment.id}?aviso=status-confirmado`);
    expect(await prisma.paymentEvent.count({ where: { paymentId: payment.id } })).toBe(1);
  });

  it("exige CSRF", async () => {
    const { payment, agent } = await ownedPage();
    const scope = mockGatewayGet("payments_abc", "approved");

    const res = await agent
      .post(`/pagamentos/${payment.id}/atualizar`)
      .type("form")
      .set("Accept", "text/html")
      .send({ _csrf: "token-falso" });

    expect(res.status).toBe(403);
    expect(scope.isDone()).toBe(false);
  });

  it("sem sessão redireciona ao login", async () => {
    const payment = await createStoredPayment();

    const res = await (
      await import("supertest")
    )
      .default(app)
      .post(`/pagamentos/${payment.id}/atualizar`)
      .type("form")
      .send({});

    expect(res.status).toBe(303);
    expect(res.headers.location).toMatch(/^\/entrar/);
  });

  it("compartilha o limite de dez segundos com a API", async () => {
    const { payment, agent, csrf } = await ownedPage();
    mockGatewayGet("payments_abc", "pending");

    await agent.post(`/api/v1/payments/${payment.id}/refresh`).send({}).expect(200);
    const res = await agent
      .post(`/pagamentos/${payment.id}/atualizar`)
      .type("form")
      .set("Accept", "text/html")
      .send({ _csrf: csrf });

    expect(res.status).toBe(429);
    expect(res.text).toContain("Muitas tentativas");
    expect(res.text).toContain(`href="/pagamentos/${payment.id}"`);
  });

  it("falha do gateway mostra a página de erro com volta ao pagamento", async () => {
    const { payment, agent, csrf } = await ownedPage();
    nock(GATEWAY_ORIGIN).get("/api/v1/payments/payments_abc").times(3).reply(503, {});

    const res = await agent
      .post(`/pagamentos/${payment.id}/atualizar`)
      .type("form")
      .set("Accept", "text/html")
      .send({ _csrf: csrf });

    expect(res.status).toBe(502);
    expect(res.text).toContain("Nada foi alterado");
    expect(res.text).toContain(`href="/pagamentos/${payment.id}"`);
  });
});

describe("POST /pagamentos/:id/cancelar", () => {
  it("cancela, redireciona e mostra o novo estado na linha do tempo", async () => {
    const { payment, agent, csrf } = await ownedPage();
    mockGatewayAction("payments_abc", "cancel", "cancelled");

    const res = await agent
      .post(`/pagamentos/${payment.id}/cancelar`)
      .type("form")
      .send({ _csrf: csrf });

    expect(res.status).toBe(303);
    expect(res.headers.location).toBe(`/pagamentos/${payment.id}?aviso=pagamento-cancelado`);
    const page = await agent.get(res.headers.location as string);
    expect(page.text).toContain("Cancelado");
    expect(page.text).toContain("Manual");
    expect(page.text).not.toContain("/cancelar");
  });

  it("pagamento já aprovado: 409 na página de erro", async () => {
    const { payment, agent, csrf } = await ownedPage("APPROVED");

    const res = await agent
      .post(`/pagamentos/${payment.id}/cancelar`)
      .type("form")
      .set("Accept", "text/html")
      .send({ _csrf: csrf });

    expect(res.status).toBe(409);
    expect(res.text).toContain("Não é possível mudar o pagamento");
  });

  it("outra conta recebe 404 e o pagamento continua pendente", async () => {
    const { payment } = await ownedPage();
    const stranger = await loginAgent(app);
    const csrf = await getCsrfToken(stranger, "/minhas-compras");

    const res = await stranger
      .post(`/pagamentos/${payment.id}/cancelar`)
      .type("form")
      .set("Accept", "text/html")
      .send({ _csrf: csrf });

    expect(res.status).toBe(404);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe(
      "PENDING",
    );
  });
});

describe("avisos da página", () => {
  it("só exibe avisos da lista fechada, nunca o texto da URL", async () => {
    const { payment, agent } = await ownedPage();

    const res = await agent.get(`/pagamentos/${payment.id}?aviso=<script>alert(1)</script>`);

    expect(res.status).toBe(200);
    expect(res.text).not.toContain("<script>alert(1)</script>");
    // Nenhum aviso é exibido: só códigos da lista fechada viram texto.
    expect(res.text).not.toContain("data-notice");
  });
});

describe("modo demonstração na página", () => {
  const demoApp = buildTestApp({ enableSimulator: true });

  async function demoPage(status: "PENDING" | "APPROVED" = "PENDING") {
    const owner = await createUser();
    const payment = await createStoredPayment({ userId: owner.id, status });
    const agent = await loginAgent(demoApp, owner);
    const csrf = await getCsrfToken(agent, `/pagamentos/${payment.id}`);
    return { payment, agent, csrf };
  }

  it("ligado e pendente: mostra os três resultados num grupo rotulado", async () => {
    const { payment, agent } = await demoPage();

    const res = await agent.get(`/pagamentos/${payment.id}`);

    expect(res.text).toContain(`action="/pagamentos/${payment.id}/simular"`);
    expect(res.text).toContain("<legend");
    expect(res.text).toContain("Modo demonstração");
    for (const value of ["APPROVED", "DECLINED", "EXPIRED"]) {
      expect(res.text).toContain(`name="status" value="${value}"`);
    }
    expect(res.text).toContain("Nenhum dinheiro é movimentado");
  });

  it("aprovado: o bloco de demonstração some", async () => {
    const { payment, agent } = await demoPage("APPROVED");

    const res = await agent.get(`/pagamentos/${payment.id}`);

    expect(res.text).not.toContain("/simular");
  });

  it.each([
    ["APPROVED", "approve", "approved", "Aprovado"],
    ["DECLINED", "decline", "declined", "Recusado"],
    ["EXPIRED", "expire", "expired", "Expirado"],
  ] as const)(
    "%s: redireciona e aparece na linha do tempo como Simulador",
    async (status, action, remote, label) => {
      const { payment, agent, csrf } = await demoPage();
      mockGatewayAction("payments_abc", action, remote);

      const res = await agent
        .post(`/pagamentos/${payment.id}/simular`)
        .type("form")
        .send({ _csrf: csrf, status });

      expect(res.status).toBe(303);
      expect(res.headers.location).toBe(`/pagamentos/${payment.id}?aviso=simulacao-aplicada`);
      const page = await agent.get(res.headers.location as string);
      expect(page.text).toContain(label);
      expect(page.text).toContain("Simulador");
      expect(page.text).toContain("Nenhum dinheiro foi movimentado");
    },
  );

  it("exige CSRF", async () => {
    const { payment, agent } = await demoPage();
    const scope = mockGatewayAction("payments_abc", "approve", "approved");

    const res = await agent
      .post(`/pagamentos/${payment.id}/simular`)
      .type("form")
      .set("Accept", "text/html")
      .send({ status: "APPROVED" });

    expect(res.status).toBe(403);
    expect(scope.isDone()).toBe(false);
  });

  it("outra conta recebe 404", async () => {
    const { payment } = await demoPage();
    const stranger = await loginAgent(demoApp);
    const csrf = await getCsrfToken(stranger, "/minhas-compras");

    const res = await stranger
      .post(`/pagamentos/${payment.id}/simular`)
      .type("form")
      .set("Accept", "text/html")
      .send({ _csrf: csrf, status: "APPROVED" });

    expect(res.status).toBe(404);
  });

  it("desligado: a rota da página não existe e o bloco não aparece", async () => {
    const { payment, agent, csrf } = await ownedPage();

    const page = await agent.get(`/pagamentos/${payment.id}`);
    const res = await agent
      .post(`/pagamentos/${payment.id}/simular`)
      .type("form")
      .set("Accept", "text/html")
      .send({ _csrf: csrf, status: "APPROVED" });

    expect(page.text).not.toContain("Modo demonstração");
    expect(res.status).toBe(404);
  });
});
