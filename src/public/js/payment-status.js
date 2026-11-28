/**
 * Atualização automática da página de status (spec FR-010, T044).
 *
 * Só roda quando a página foi renderizada com o pagamento PENDENTE (`data-settled="false"`).
 * A cada 5 s consulta GET /api/v1/payments/:id:
 * - Quando a API disser `isSettled: true` (o status saiu de PENDING): recarrega a página.
 *   O servidor renderiza o novo estado, então os textos e as cores de cada status ficam
 *   num lugar só (view-helpers.ts), sem duplicar aqui.
 * - Depois de 10 minutos sem mudança: para e mostra o botão "Recarregar status".
 * - Com a aba em segundo plano, pula a consulta (economiza rede e a cota do servidor).
 * - Falha de rede pontual: tenta de novo no próximo ciclo, sem incomodar o usuário.
 */
(() => {
  const POLL_INTERVAL_MS = 5_000;
  const MAX_DURATION_MS = 10 * 60_000;

  const root = document.querySelector("[data-payment-id]");
  if (!root || root.dataset.settled === "true") return;

  const paymentId = root.dataset.paymentId;
  const statusText = document.querySelector("[data-auto-refresh-status]");
  const reloadButton = document.querySelector("[data-reload]");
  const loginLink = document.querySelector("[data-login-again]");
  const startedAt = Date.now();

  reloadButton?.addEventListener("click", () => window.location.reload());

  const stop = (message, action = "reload") => {
    if (statusText) statusText.textContent = message;
    if (reloadButton) reloadButton.hidden = action !== "reload";
    if (loginLink) loginLink.hidden = action !== "login";
  };

  const check = async () => {
    if (Date.now() - startedAt > MAX_DURATION_MS) {
      stop("A atualização automática parou depois de 10 minutos.");
      return;
    }

    if (!document.hidden) {
      try {
        const response = await fetch(`/api/v1/payments/${encodeURIComponent(paymentId)}`, {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (response.status === 401) {
          stop("Sua sessão expirou. Entre novamente para continuar acompanhando.", "login");
          return;
        }
        if (response.status === 404) {
          stop("Este pagamento não está disponível para esta conta.", "none");
          return;
        }
        if (response.ok) {
          const payment = await response.json();
          if (payment.isSettled) {
            window.location.reload();
            return;
          }
        }
      } catch {
        // Rede instável: tenta de novo no próximo ciclo.
      }
    }

    setTimeout(check, POLL_INTERVAL_MS);
  };

  setTimeout(check, POLL_INTERVAL_MS);
})();
