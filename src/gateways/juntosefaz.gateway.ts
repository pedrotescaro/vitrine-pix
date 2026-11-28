/**
 * Adapter do gateway Juntos Se Faz (staging).
 *
 * Única parte do sistema que conhece a API da Juntos Se Faz: URL, cabeçalhos, formato
 * do corpo, nomes dos status e códigos de erro. O resto do código só enxerga a
 * interface `PaymentGateway` (payment-gateway.ts).
 *
 * Responsabilidades:
 * - converter centavos → decimal (único lugar do sistema onde isso acontece);
 * - limitar o tempo de cada chamada (timeout com AbortController);
 * - tentar de novo com espera crescente (backoff) só quando faz sentido;
 * - validar a resposta com Zod e traduzir o status para o nosso enum;
 * - transformar qualquer falha em `GatewayError`, sem expor o token.
 *
 * Referência: docs/gateway/juntosefaz.md e respostas reais em docs/gateway/samples.md.
 *
 * ⚠️ Nunca confie no front-end: o token só existe aqui, no servidor.
 */
import { z } from "zod";
import { PaymentStatus } from "../generated/prisma/enums.js";
import { centsToDecimal } from "../lib/money.js";
import type { Logger } from "../lib/logger.js";
import { GatewayError } from "./gateway.errors.js";
import type {
  CreateGatewayPaymentInput,
  GatewayPayment,
  PaymentGateway,
  SimulatedOutcome,
} from "./payment-gateway.js";

/** Resultado da demonstração → ação documentada do staging (docs/gateway/juntosefaz.md). */
const SIMULATION_ACTIONS: Readonly<Record<SimulatedOutcome, string>> = {
  APPROVED: "approve",
  DECLINED: "decline",
  EXPIRED: "expire",
};

export interface JuntosSeFazGatewayOptions {
  baseUrl: string;
  token: string;
  /** Tempo máximo de CADA tentativa, em ms. */
  timeoutMs: number;
  logger: Logger;
  /** Espera antes de cada nova tentativa. Padrão: 2 retries, com 300 ms e 900 ms. */
  retryDelaysMs?: readonly number[];
  /** Injetável para testes. Padrão: o `fetch` nativo do Node. */
  fetch?: typeof fetch;
}

/** Status de texto do gateway → nosso enum. O que não estiver aqui é recusado. */
const STATUS_MAP: Readonly<Record<string, PaymentStatus>> = {
  pending: PaymentStatus.PENDING,
  approved: PaymentStatus.APPROVED,
  declined: PaymentStatus.DECLINED,
  failed: PaymentStatus.FAILED,
  cancelled: PaymentStatus.CANCELLED,
  expired: PaymentStatus.EXPIRED,
  refunded: PaymentStatus.REFUNDED,
};

/** Formato mínimo que exigimos de qualquer resposta de pagamento. Campos extras são ignorados. */
const paymentResponseSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
  pix_code: z.string().nullish(),
});

/** Corpo de erro do gateway: `{ "error": "invalid_token" }`. */
const errorResponseSchema = z.object({ error: z.string() });

/** HTTP que vale a pena repetir: excesso de requisições e falhas temporárias do servidor. */
const isRetryable = (status: number) => status === 429 || status >= 500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class JuntosSeFazGateway implements PaymentGateway {
  readonly provider = "juntosefaz";

  private readonly baseUrl: string;
  private readonly retryDelaysMs: readonly number[];
  private readonly fetchFn: typeof fetch;

  constructor(private readonly options: JuntosSeFazGatewayOptions) {
    // Sem barra no final, para montar `${baseUrl}/payments` sem barra dupla.
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.retryDelaysMs = options.retryDelaysMs ?? [300, 900];
    this.fetchFn = options.fetch ?? fetch;
  }

  async createPayment(input: CreateGatewayPaymentInput): Promise<GatewayPayment> {
    const body = await this.request("POST", "/payments", {
      amount: centsToDecimal(input.amountCents), // a API espera decimal: 3990 → 39.9
      currency: input.currency,
      reference: input.reference,
      method: input.method,
      name: input.customerName,
      email: input.customerEmail,
      description: input.description,
    });
    return this.toGatewayPayment(body);
  }

  async getPayment(gatewayPaymentId: string): Promise<GatewayPayment> {
    const body = await this.request("GET", `/payments/${encodeURIComponent(gatewayPaymentId)}`);
    return this.toGatewayPayment(body);
  }

  async cancelPayment(gatewayPaymentId: string, reason?: string): Promise<GatewayPayment> {
    return this.action(gatewayPaymentId, "cancel", reason);
  }

  async refundPayment(gatewayPaymentId: string, reason?: string): Promise<GatewayPayment> {
    return this.action(gatewayPaymentId, "refund", reason);
  }

  async simulate(gatewayPaymentId: string, outcome: SimulatedOutcome): Promise<GatewayPayment> {
    return this.action(gatewayPaymentId, SIMULATION_ACTIONS[outcome]);
  }

  private async action(gatewayPaymentId: string, action: string, reason?: string) {
    const body = await this.request(
      "POST",
      `/payments/${encodeURIComponent(gatewayPaymentId)}/${action}`,
      reason ? { reason } : {},
    );
    return this.toGatewayPayment(body);
  }

  /**
   * Faz a chamada com timeout e retry e devolve o JSON da resposta de sucesso.
   * Qualquer falha sai como GatewayError.
   */
  private async request(method: "GET" | "POST", path: string, body?: unknown): Promise<unknown> {
    if (!this.options.token) {
      // Sem token não adianta chamar: o gateway responderia 401.
      this.options.logger.warn({ gateway: this.provider }, "JUNTOSEFAZ_TOKEN não configurado");
      throw new GatewayError("unavailable", [], { gatewayCode: "missing_token" });
    }

    const maxAttempts = this.retryDelaysMs.length + 1;

    for (let attempt = 1; ; attempt += 1) {
      const response = await this.send(method, path, body, attempt);

      if (response.ok) {
        return this.parseJson(response, method, path);
      }

      if (isRetryable(response.status) && attempt < maxAttempts) {
        // Backoff: espera um pouco mais a cada tentativa, para não piorar a sobrecarga.
        await sleep(this.retryDelaysMs[attempt - 1] ?? 0);
        continue;
      }

      throw await this.httpError(response);
    }
  }

  /** Uma tentativa: aplica o timeout e registra método, rota, status e duração. */
  private async send(
    method: string,
    path: string,
    body: unknown,
    attempt: number,
  ): Promise<Response> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.options.timeoutMs);
    const started = performance.now();
    const log = { gateway: this.provider, method, path, attempt };

    try {
      const response = await this.fetchFn(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.options.token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
        signal: controller.signal,
      });
      this.options.logger.info(
        { ...log, status: response.status, durationMs: Math.round(performance.now() - started) },
        "chamada ao gateway",
      );
      return response;
    } catch (error) {
      const durationMs = Math.round(performance.now() - started);
      if (timedOut) {
        // Timeout NÃO é repetido: o gateway pode ter criado a cobrança e só demorado.
        // Repetir arriscaria cobrança duplicada (docs/DECISIONS.md).
        this.options.logger.warn({ ...log, durationMs }, "gateway não respondeu a tempo");
        throw new GatewayError("timeout");
      }
      // Falha de rede (DNS, conexão recusada): o gateway está inacessível.
      this.options.logger.error(
        { ...log, durationMs, errorName: error instanceof Error ? error.name : "unknown" },
        "falha de rede ao chamar o gateway",
      );
      throw new GatewayError("unavailable");
    } finally {
      clearTimeout(timer);
    }
  }

  private async parseJson(response: Response, method: string, path: string): Promise<unknown> {
    try {
      return await response.json();
    } catch {
      this.options.logger.error(
        { gateway: this.provider, method, path },
        "resposta do gateway não é JSON",
      );
      throw new GatewayError("bad_request", [], { httpStatus: response.status });
    }
  }

  /** Traduz uma resposta HTTP de erro (depois dos retries) em GatewayError. */
  private async httpError(response: Response): Promise<GatewayError> {
    const parsed = errorResponseSchema.safeParse(await response.json().catch(() => null));
    const meta = {
      httpStatus: response.status,
      ...(parsed.success && { gatewayCode: parsed.data.error }),
    };
    this.options.logger.warn({ gateway: this.provider, ...meta }, "gateway respondeu com erro");

    const status = response.status;
    if (status === 422) return new GatewayError("invalid_amount", [], meta);
    if (status === 429) return new GatewayError("rate_limited", [], meta);
    // 401 token inválido, 404 rota errada, 503 sandbox fora, 5xx após retries: indisponível.
    if (status === 401 || status === 404 || status >= 500) {
      return new GatewayError("unavailable", [], meta);
    }
    // 400 JSON inválido, 413 corpo grande e qualquer outro 4xx: erro no nosso pedido.
    return new GatewayError("bad_request", [], meta);
  }

  /** Valida a resposta e traduz o status. Status desconhecido é recusado, não adivinhado. */
  private toGatewayPayment(body: unknown): GatewayPayment {
    const parsed = paymentResponseSchema.safeParse(body);
    if (!parsed.success) {
      this.options.logger.error(
        {
          gateway: this.provider,
          issues: parsed.error.issues.map((issue) => issue.path.join(".")),
        },
        "resposta do gateway fora do formato esperado",
      );
      throw new GatewayError("bad_request");
    }

    const status = STATUS_MAP[parsed.data.status];
    if (!status) {
      // Ex.: "captured", "confirmed", "updated": não existem no nosso modelo.
      this.options.logger.error(
        { gateway: this.provider, gatewayStatus: parsed.data.status },
        "status desconhecido do gateway",
      );
      throw new GatewayError("bad_request", [], {
        gatewayCode: `unknown_status:${parsed.data.status}`,
      });
    }

    return {
      gatewayPaymentId: parsed.data.id,
      status,
      pixCode: parsed.data.pix_code ?? null,
      raw: body,
    };
  }
}
