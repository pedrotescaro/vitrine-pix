/**
 * Carrossel de destaques da vitrine (melhoria progressiva).
 *
 * Sem JavaScript, o carrossel já funciona: é uma lista com rolagem horizontal e
 * "scroll-snap" (CSS), que se arrasta com o dedo ou a roda do mouse.
 * Este script só acrescenta:
 *   - setas anterior/próximo (os botões começam com `hidden` e aparecem aqui);
 *   - troca automática a cada 6 s, pausada quando o mouse ou o foco está no carrossel
 *     e desligada para quem pediu menos movimento no sistema (prefers-reduced-motion).
 */
(() => {
  const AUTOPLAY_MS = 6000;

  const root = document.querySelector("[data-carousel]");
  const track = root?.querySelector("[data-carousel-track]");
  if (!root || !track || track.children.length < 2) return;

  const controls = root.querySelector("[data-carousel-controls]");
  const prev = root.querySelector("[data-carousel-prev]");
  const next = root.querySelector("[data-carousel-next]");
  if (controls) controls.hidden = false;

  /**
   * Distância entre o início de um slide e o do próximo (largura + espaço entre eles).
   * No celular cabe 1 slide por vez; no desktop, 2 (ver app.css).
   */
  const step = () => {
    const [first, second] = track.children;
    return second.offsetLeft - first.offsetLeft;
  };

  /** Índice do primeiro slide visível agora (a rolagem pode ter vindo do usuário). */
  const currentIndex = () => Math.round(track.scrollLeft / step());

  const goTo = (index) => {
    const visible = Math.max(1, Math.round(track.clientWidth / step()));
    const positions = track.children.length - visible + 1; // posições possíveis de rolagem
    const target = ((index % positions) + positions) % positions; // dá a volta nos dois sentidos
    track.scrollTo({ left: target * step(), behavior: "smooth" });
  };

  prev?.addEventListener("click", () => goTo(currentIndex() - 1));
  next?.addEventListener("click", () => goTo(currentIndex() + 1));

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion) return;

  let paused = false;
  for (const [event, value] of [
    ["mouseenter", true],
    ["mouseleave", false],
    ["focusin", true],
    ["focusout", false],
  ]) {
    root.addEventListener(event, () => (paused = value));
  }

  setInterval(() => {
    if (!paused && !document.hidden) goTo(currentIndex() + 1);
  }, AUTOPLAY_MS);
})();
