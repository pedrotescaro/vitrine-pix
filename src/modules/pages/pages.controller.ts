/**
 * Controller das páginas (SSR com EJS). Contrato em specs/001-checkout-pix/contracts/pages.md.
 *
 * Como os controllers da API, este só traduz HTTP: lê a requisição, chama os services
 * (os MESMOS usados pela API) e escolhe o que renderizar. Nenhuma regra de pagamento
 * fica aqui, por isso página e API se comportam igual.
 *
 * ⚠️ Nunca confie no front-end: o formulário só manda nome e e-mail. O produto vem
 * do slug da URL, e o preço vem do banco, dentro do PaymentService.
 */
import type { Request, RequestHandler } from "express";
import { AppError } from "../../errors/app-error.js";
import { authenticatedUser } from "../../middlewares/auth.js";
import { loginPath, safeReturnPath } from "../auth/return-path.js";
import {
  cancelPaymentSchema,
  createPaymentSchema,
  paymentIdParamsSchema,
  paymentListQuerySchema,
  simulatePaymentSchema,
} from "../payments/payment.schemas.js";
import type { PaymentService } from "../payments/payment.service.js";
import { productSearchQuerySchema, productSlugParamsSchema } from "../products/product.schemas.js";
import type { ProductDto, ProductService } from "../products/product.service.js";
import { failureMessage, paymentNotice, statusView } from "./view-helpers.js";

export interface PagesDependencies {
  products: ProductService;
  payments: PaymentService;
  /** Mostra o bloco "Modo demonstração" (ENABLE_SIMULATOR). */
  enableSimulator: boolean;
}

/** O que o comprador digitou, devolvido ao formulário quando há erro (spec FR-015). */
interface PurchaseFormValues {
  customerName: string;
  customerEmail: string;
}

/** Erro geral do formulário (ex.: gateway fora), com link para o pagamento que falhou. */
interface PurchaseFormError {
  message: string;
  paymentId?: string;
}

interface ProductPageModel {
  product: ProductDto;
  values: PurchaseFormValues;
  loginUrl: string;
  /** Mensagem de erro por campo, mostrada ao lado de cada input. */
  fieldErrors: Partial<Record<keyof PurchaseFormValues, string>>;
  formError: PurchaseFormError | null;
}

const EMPTY_FORM: PurchaseFormValues = { customerName: "", customerEmail: "" };

/**
 * Lê um campo do formulário como texto. Campo repetido (`?a=1&a=2`) ou ausente vira "".
 * O body de formulário é controlado pelo cliente: nunca assumir o tipo.
 */
function formField(req: Request, name: keyof PurchaseFormValues): string {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null) return "";
  const value: unknown = (body as Record<string, unknown>)[name];
  return typeof value === "string" ? value : "";
}

/** Slug inválido ou produto inexistente/inativo: o mesmo 404, sem revelar a diferença. */
async function findProduct(products: ProductService, params: unknown): Promise<ProductDto> {
  const parsed = productSlugParamsSchema.safeParse(params);
  if (!parsed.success) {
    throw new AppError(404, "product_not_found", "Produto indisponível.");
  }
  return products.getActiveBySlug(parsed.data.slug);
}

/** Id malformado não pode existir: para o comprador, é o mesmo que não encontrado. */
function paymentIdOf(params: unknown): string {
  const parsed = paymentIdParamsSchema.safeParse(params);
  if (!parsed.success) {
    throw new AppError(404, "payment_not_found", "Pagamento não encontrado.");
  }
  return parsed.data.id;
}

/** Volta ao detalhe com um aviso da lista fechada (view-helpers.ts). */
function backToPayment(id: string, notice: string): string {
  return `/pagamentos/${id}?aviso=${notice}`;
}

/** O `paymentId` que o PaymentService anexa aos erros de gateway (details: [{ paymentId }]). */
function failedPaymentId(error: AppError): string | undefined {
  const detail: unknown = error.details[0];
  if (typeof detail === "object" && detail !== null && "paymentId" in detail) {
    return typeof detail.paymentId === "string" ? detail.paymentId : undefined;
  }
  return undefined;
}

export function createPagesController({ products, payments, enableSimulator }: PagesDependencies) {
  /** GET /?q= — vitrine, com busca opcional. Busca inválida (> 80 caracteres) vira 400. */
  const home: RequestHandler = async (req, res) => {
    const search = productSearchQuerySchema.parse(req.query).q ?? "";
    res.render("pages/home", {
      pageTitle: search ? `Busca: ${search}` : "Produtos digitais",
      search,
      products: await products.listActive(search),
    });
  };

  /** GET /produtos/:slug — detalhe + formulário vazio. */
  const showProduct: RequestHandler = async (req, res) => {
    const product = await findProduct(products, req.params);
    const currentUser = res.locals.currentUser;
    res.render("pages/product", {
      pageTitle: product.title,
      product,
      values: currentUser
        ? { customerName: currentUser.name, customerEmail: currentUser.email }
        : EMPTY_FORM,
      loginUrl: loginPath(safeReturnPath(req.originalUrl)),
      fieldErrors: {},
      formError: null,
    } satisfies ProductPageModel & { pageTitle: string });
  };

  /** POST /produtos/:slug/comprar — valida, cria o pagamento e redireciona. */
  const purchase: RequestHandler = async (req, res) => {
    const product = await findProduct(products, req.params);
    const values: PurchaseFormValues = {
      customerName: formField(req, "customerName"),
      customerEmail: formField(req, "customerEmail"),
    };
    const renderForm = (
      status: number,
      model: Omit<ProductPageModel, "product" | "values" | "loginUrl">,
    ) => {
      res.status(status).render("pages/product", {
        pageTitle: product.title,
        product,
        values,
        loginUrl: loginPath(`/produtos/${product.slug}`),
        ...model,
      } satisfies ProductPageModel & { pageTitle: string });
    };

    // Mesmo schema da API. O productId vem do banco (pelo slug), nunca do formulário.
    const parsed = createPaymentSchema.safeParse({ productId: product.id, ...values });
    if (!parsed.success) {
      const fieldErrors: ProductPageModel["fieldErrors"] = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        // Guarda só a primeira mensagem de cada campo (a mais relevante).
        if ((field === "customerName" || field === "customerEmail") && !fieldErrors[field]) {
          fieldErrors[field] = issue.message;
        }
      }
      // 422: o servidor entendeu o pedido, mas os dados não passaram na validação.
      renderForm(422, { fieldErrors, formError: null });
      return;
    }

    try {
      const payment = await payments.createPayment(parsed.data, authenticatedUser(res).id);
      // 303 See Other: depois de um POST, o navegador faz GET na página de status.
      // Recarregar a página de status não reenvia o formulário (padrão Post/Redirect/Get).
      res.redirect(303, `/pagamentos/${payment.id}`);
    } catch (error) {
      // Falhas esperadas da cobrança (gateway fora, valor recusado): volta ao formulário
      // com um aviso, sem perder o que foi digitado. O resto segue para o errorHandler.
      if (error instanceof AppError && (error.status >= 500 || error.code === "invalid_amount")) {
        const paymentId = failedPaymentId(error);
        renderForm(error.status, {
          fieldErrors: {},
          formError: { message: error.message, ...(paymentId && { paymentId }) },
        });
        return;
      }
      throw error;
    }
  };

  /** GET /pagamentos/:id — status, Pix copiável, ações e linha do tempo. */
  const showPayment: RequestHandler = async (req, res) => {
    const id = paymentIdOf(req.params);
    const { payment, actions } = await payments.getPaymentPage(id, authenticatedUser(res).id);
    const query = req.query as Record<string, unknown>;

    res.render("pages/payment-status", {
      pageTitle: `Pagamento: ${payment.product.title}`,
      payment,
      status: statusView(payment.status),
      failure: payment.status === "FAILED" ? failureMessage(payment.failureReason) : null,
      loginUrl: loginPath(safeReturnPath(req.originalUrl)),
      notice: paymentNotice(query.aviso),
      actions: { ...actions, canSimulate: enableSimulator && actions.canSimulate },
    });
  };

  /** POST /pagamentos/:id/atualizar — reconcilia com o gateway e volta ao detalhe. */
  const refreshPayment: RequestHandler = async (req, res) => {
    const id = paymentIdOf(req.params);
    const { changed } = await payments.refreshPayment(id, authenticatedUser(res).id);
    res.redirect(303, backToPayment(id, changed ? "status-atualizado" : "status-confirmado"));
  };

  /** POST /pagamentos/:id/cancelar — cancela o pendente e volta ao detalhe. */
  const cancelPayment: RequestHandler = async (req, res) => {
    const id = paymentIdOf(req.params);
    // O formulário não tem campo de motivo; `_csrf` e extras são descartados pelo schema.
    const { reason } = cancelPaymentSchema.parse({});
    await payments.cancelPayment(id, authenticatedUser(res).id, reason);
    res.redirect(303, backToPayment(id, "pagamento-cancelado"));
  };

  /** GET /minhas-compras — histórico paginado da conta autenticada. */
  const purchaseHistory: RequestHandler = async (req, res) => {
    const { page } = paymentListQuerySchema.parse(req.query);
    const history = await payments.listPayments(authenticatedUser(res).id, page);
    res.render("pages/purchase-history", {
      pageTitle: "Minhas compras",
      history,
    });
  };

  /** POST /pagamentos/:id/simular — só existe no modo demonstração. */
  const simulatePayment: RequestHandler = async (req, res) => {
    const id = paymentIdOf(req.params);
    const { status } = simulatePaymentSchema.parse(req.body);
    await payments.simulatePayment(id, authenticatedUser(res).id, status);
    res.redirect(303, backToPayment(id, "simulacao-aplicada"));
  };

  return {
    cancelPayment,
    home,
    purchase,
    purchaseHistory,
    refreshPayment,
    showPayment,
    showProduct,
    simulatePayment,
  };
}
