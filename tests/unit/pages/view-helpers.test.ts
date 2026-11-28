import { describe, expect, it } from "vitest";
import { PaymentEventSource, PaymentStatus } from "../../../src/generated/prisma/enums.js";
import {
  eventSourceLabel,
  failureMessage,
  formatDateTime,
  statusView,
  summarize,
} from "../../../src/modules/pages/view-helpers.js";

describe("statusView", () => {
  it.each([
    [PaymentStatus.PENDING, "Pendente", "pending"],
    [PaymentStatus.APPROVED, "Aprovado", "success"],
    [PaymentStatus.DECLINED, "Recusado", "danger"],
    [PaymentStatus.FAILED, "Falhou", "danger"],
    [PaymentStatus.CANCELLED, "Cancelado", "neutral"],
    [PaymentStatus.EXPIRED, "Expirado", "neutral"],
    [PaymentStatus.REFUNDED, "Reembolsado", "info"],
  ])("%s → rótulo %s, tom %s", (status, label, tone) => {
    expect(statusView(status)).toMatchObject({ label, tone });
  });

  it("toda mensagem de status é um texto em português, não só uma cor", () => {
    for (const status of Object.values(PaymentStatus)) {
      expect(statusView(status).message.length).toBeGreaterThan(10);
    }
  });
});

describe("failureMessage", () => {
  it.each([
    ["gateway_unavailable", /indisponível/i],
    ["gateway_timeout", /demorou/i],
    ["gateway_rate_limited", /muitas/i],
    ["invalid_amount", /valor/i],
  ])("%s tem mensagem própria", (reason, expected) => {
    expect(failureMessage(reason)).toMatch(expected);
  });

  it("motivo desconhecido ou vazio cai numa mensagem genérica", () => {
    expect(failureMessage("qualquer_coisa")).toMatch(/não foi possível/i);
    expect(failureMessage(null)).toMatch(/não foi possível/i);
  });
});

describe("summarize", () => {
  it("devolve o texto inteiro quando cabe no limite", () => {
    expect(summarize("Texto curto", 50)).toBe("Texto curto");
  });

  it("corta no fim de uma palavra e adiciona reticências", () => {
    expect(summarize("Guia prático para criar sua primeira API", 20)).toBe("Guia prático para…");
  });

  it("nunca passa do limite (contando as reticências)", () => {
    const result = summarize("a".repeat(300), 140);
    expect(result.length).toBeLessThanOrEqual(140);
    expect(result.endsWith("…")).toBe(true);
  });
});

describe("eventSourceLabel", () => {
  it("chama o primeiro evento de Criação, independentemente da origem técnica", () => {
    expect(eventSourceLabel({ fromStatus: null, source: PaymentEventSource.API })).toBe("Criação");
  });

  it.each([
    [PaymentEventSource.API, "API"],
    [PaymentEventSource.WEBHOOK, "Webhook"],
    [PaymentEventSource.POLL, "Consulta"],
    [PaymentEventSource.MANUAL, "Manual"],
    [PaymentEventSource.SIMULATOR, "Simulador"],
  ])("traduz %s como %s", (source, label) => {
    expect(eventSourceLabel({ fromStatus: PaymentStatus.PENDING, source })).toBe(label);
  });
});

describe("formatDateTime", () => {
  it("formata data e hora no fuso de São Paulo", () => {
    expect(formatDateTime("2026-11-28T15:30:00.000Z")).toMatch(/28\/11\/2026.*12:30/);
  });
});
