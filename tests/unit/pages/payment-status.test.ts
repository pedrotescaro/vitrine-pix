import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const script = readFileSync(
  new URL("../../../src/public/js/payment-status.js", import.meta.url),
  "utf8",
);

interface FakeElement {
  dataset: Record<string, string>;
  hidden: boolean;
  textContent: string;
  addEventListener: ReturnType<typeof vi.fn>;
}

function element(dataset: Record<string, string> = {}): FakeElement {
  return { dataset, hidden: true, textContent: "", addEventListener: vi.fn() };
}

function runStatusScript(response: { status: number; ok: boolean; json?: () => Promise<unknown> }) {
  const root = element({ paymentId: "payment-id", settled: "false" });
  const status = element();
  const reloadButton = element();
  const loginLink = element();
  const reload = vi.fn();
  const timers: Array<() => Promise<void>> = [];
  const elements: Record<string, FakeElement> = {
    "[data-payment-id]": root,
    "[data-auto-refresh-status]": status,
    "[data-reload]": reloadButton,
    "[data-login-again]": loginLink,
  };

  runInNewContext(script, {
    Date: { now: () => 0 },
    document: {
      hidden: false,
      querySelector: (selector: string) => elements[selector] ?? null,
    },
    encodeURIComponent,
    fetch: vi.fn().mockResolvedValue(response),
    setTimeout: (callback: () => Promise<void>) => {
      timers.push(callback);
    },
    window: { location: { reload } },
  });

  return { loginLink, reload, reloadButton, status, timers };
}

describe("acompanhamento automático do pagamento", () => {
  it("para no 401 e oferece entrar novamente", async () => {
    const state = runStatusScript({ status: 401, ok: false });

    expect(state.timers).toHaveLength(1);
    await state.timers.shift()?.();

    expect(state.status.textContent).toMatch(/sessão expirou/i);
    expect(state.loginLink.hidden).toBe(false);
    expect(state.reloadButton.hidden).toBe(true);
    expect(state.timers).toHaveLength(0);
  });

  it("recarrega ao receber um estado resolvido sem agendar outro ciclo", async () => {
    const state = runStatusScript({
      status: 200,
      ok: true,
      json: () => Promise.resolve({ isSettled: true }),
    });

    await state.timers.shift()?.();

    expect(state.reload).toHaveBeenCalledOnce();
    expect(state.timers).toHaveLength(0);
  });
});
