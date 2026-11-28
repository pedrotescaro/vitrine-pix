import { Writable } from "node:stream";
import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { REDACTED_PATHS } from "../../../src/lib/logger.js";

function capture(entry: Record<string, unknown>): string {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  pino({ redact: { paths: REDACTED_PATHS, censor: "[REDACTED]" } }, stream).info(entry, "teste");
  return lines.join("");
}

describe("redação do logger", () => {
  it("esconde a assinatura do webhook, o cookie e o token nos cabeçalhos da requisição", () => {
    const signature = "a".repeat(64);
    const output = capture({
      req: {
        headers: {
          "x-signature": signature,
          cookie: "vp.sid=sessao-ficticia",
          authorization: "Bearer token-ficticio-de-teste",
        },
      },
    });

    expect(output).not.toContain(signature);
    expect(output).not.toContain("sessao-ficticia");
    expect(output).not.toContain("token-ficticio");
    expect(output).toContain("[REDACTED]");
  });
});
