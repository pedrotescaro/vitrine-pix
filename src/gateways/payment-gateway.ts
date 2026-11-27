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

export interface PaymentGateway {
  /** Nome do provedor, gravado em `Payment.gatewayProvider`. */
  readonly provider: string;
  createPayment(input: CreateGatewayPaymentInput): Promise<GatewayPayment>;
  getPayment(gatewayPaymentId: string): Promise<GatewayPayment>;
  /** Rota própria na feature 003. */
  cancelPayment(gatewayPaymentId: string, reason?: string): Promise<GatewayPayment>;
  /** Rota própria na feature 003. */
  refundPayment(gatewayPaymentId: string, reason?: string): Promise<GatewayPayment>;
}
