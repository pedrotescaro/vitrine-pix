/**
 * Botão "Copiar código Pix" com feedback (spec FR-008, T042).
 *
 * Usa a Clipboard API (`navigator.clipboard`), que só existe em contexto seguro
 * (HTTPS ou localhost). Se não estiver disponível ou falhar, seleciona o texto do
 * campo para o usuário copiar com Ctrl+C. O resultado é anunciado num `aria-live`,
 * para leitores de tela também saberem que copiou.
 */
(() => {
  const FEEDBACK_MS = 2000;

  for (const button of document.querySelectorAll("[data-copy-target]")) {
    const field = document.getElementById(button.dataset.copyTarget);
    const feedback = button.parentElement?.querySelector("[data-copy-feedback]");
    if (!field) continue;

    let timer;
    const show = (message) => {
      if (!feedback) return;
      feedback.textContent = message;
      clearTimeout(timer);
      timer = setTimeout(() => (feedback.textContent = ""), FEEDBACK_MS);
    };

    const selectFallback = () => {
      field.focus();
      field.select();
      show("Código selecionado: use Ctrl+C para copiar.");
    };

    button.addEventListener("click", async () => {
      if (!navigator.clipboard) {
        selectFallback();
        return;
      }
      try {
        await navigator.clipboard.writeText(field.value);
        show("Copiado!");
      } catch {
        selectFallback();
      }
    });
  }
})();
