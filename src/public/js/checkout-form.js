/**
 * Formulário de compra: evita clique duplo (spec FR-016, T048).
 *
 * No primeiro envio válido, desabilita o botão e troca o texto para "Processando...".
 * Envios seguintes são bloqueados. A proteção real contra cobrança duplicada fica no
 * servidor (cada envio gera um pagamento com `reference` único); isto aqui é conforto
 * para o usuário e economia de chamadas ao gateway.
 *
 * Sem dependências e sem JS inline: carregado com `defer` pela página do produto.
 */
(() => {
  const form = document.querySelector("[data-checkout-form]");
  if (!form) return;

  const button = form.querySelector('button[type="submit"]');
  const originalLabel = button ? button.textContent : "";
  let submitting = false;

  form.addEventListener("submit", (event) => {
    if (submitting) {
      event.preventDefault(); // segundo clique: ignora
      return;
    }
    submitting = true;
    if (button) {
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      button.textContent = button.dataset.submitLabel || "Processando...";
    }
  });

  // Ao voltar com o botão "voltar" do navegador, a página pode vir do cache (bfcache)
  // com o botão ainda desabilitado. Aqui ele volta ao normal.
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted || !button) return;
    submitting = false;
    button.disabled = false;
    button.removeAttribute("aria-busy");
    button.textContent = originalLabel;
  });
})();
