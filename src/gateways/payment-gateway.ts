/**
 * Contrato de qualquer gateway de pagamento.
 *
 * O service de pagamentos depende SÓ desta interface, nunca do cliente HTTP de um
 * provedor. Para plugar a Pagsmile depois, basta criar outro adapter que implemente
 * `PaymentGateway`, sem mexer na regra de negócio. Isso é o padrão Adapter com
 * inversão de dependência (o "D" do SOLID).
 *
 * Regras do contrato:
 * - Valores entram em centavos. Cada adapter converte para o formato do provedor.
 * - Status saem já traduzidos para o nosso enum `PaymentStatus`.
 * - Falhas saem como `GatewayError` (gateway.errors.ts), nunca como erro cru de HTTP.
 */
import type { PaymentStatus } from "../generated/prisma/enums.js";

export interface CreateGatewayPaymentInput {
  /** Id do nosso pagamento. Vai como `reference` e serve de chave de idempotência. */
  reference: string;
  amountCents: number;
  currency: string;
  method: string;
  customerName: string;
  customerEmail: string;
  /** Texto que identifica a compra (título do produto). */
  description: string;
}

export interface GatewayPayment {
  gatewayPaymentId: string;
  status: PaymentStatus;
  /** Código Pix copia e cola. Nulo quando a resposta não traz (ex.: consulta). */
  pixCode: string | null;
  /** Resposta original do provedor, para log e depuração. Não expor ao cliente. */
  raw: unknown;
}

/** Resultados que o modo demonstração pode pedir ao gateway (feature 003). */
export const SIMULATED_OUTCOMES = ["APPROVED", "DECLINED", "EXPIRED"] as const;
export type SimulatedOutcome = (typeof SIMULATED_OUTCOMES)[number];

export interface PaymentGateway {
  /** Nome do provedor, gravado em `Payment.gatewayProvider`. */
  readonly provider: string;
  createPayment(input: CreateGatewayPaymentInput): Promise<GatewayPayment>;
  /** Consulta o estado atual no provedor (reconciliação). */
  getPayment(gatewayPaymentId: string): Promise<GatewayPayment>;
  cancelPayment(gatewayPaymentId: string, reason?: string): Promise<GatewayPayment>;
  refundPayment(gatewayPaymentId: string, reason?: string): Promise<GatewayPayment>;
  /**
   * Pede ao ambiente de testes do provedor um resultado final (modo demonstração).
   * Quem chama decide se a transição é permitida; o adapter só traduz a ação.
   */
  simulate(gatewayPaymentId: string, outcome: SimulatedOutcome): Promise<GatewayPayment>;
}
