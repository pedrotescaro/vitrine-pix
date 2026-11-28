/** Exercita o store PostgreSQL e os cookies da sessão sem depender das rotas de login. */
import express from "express";
import session, { type SessionData } from "express-session";
import request, { type Response } from "supertest";
import { describe, expect, it } from "vitest";
import { createSessionMiddleware } from "../../src/modules/auth/session.js";
import {
  buildTestApp,
  createUser,
  prisma,
  TEST_SESSION_SECRET,
  testSessionStore,
} from "./helpers.js";

const { store } = testSessionStore;
const userId = "be2d6870-efcb-4214-b7a0-e8f78732b22d";
const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

function saveSession(sid: string, expires: Date): Promise<void> {
  const cookie = new session.Cookie();
  cookie.expires = expires;
  const data = { cookie, userId };
  return new Promise((resolve, reject) => {
    store.set(sid, data, (error?: Error) => (error ? reject(error) : resolve()));
  });
}

function loadSession(sid: string): Promise<SessionData | null | undefined> {
  return new Promise((resolve, reject) => {
    store.get(sid, (error: Error | null, data) => (error ? reject(error) : resolve(data)));
  });
}

function findSessions() {
  return prisma.$queryRaw<{ sid: string; sess: unknown; expire: Date }[]>`
    SELECT sid, sess, expire FROM "session"
  `;
}

function buildSessionFixture(secureCookies: boolean, accountId = userId) {
  const fixture = express();
  fixture.set("trust proxy", 1);
  fixture.use(createSessionMiddleware({ store, secret: TEST_SESSION_SECRET, secureCookies }));
  fixture.post("/criar-sessao", (req, res) => {
    req.session.userId = accountId;
    res.sendStatus(204);
  });
  return fixture;
}

function sessionCookie(response: Response): string {
  const values = response.headers["set-cookie"] as string[] | undefined;
  const cookie = values?.find((value) => value.startsWith("vp.sid="));
  if (!cookie) throw new Error("O cabeçalho Set-Cookie precisa incluir vp.sid.");
  return cookie;
}

describe("sessões no PostgreSQL", () => {
  it("recebe do Prisma a tabela e o índice esperados pelo store", async () => {
    const columns = await prisma.$queryRaw`
      SELECT column_name AS name, data_type AS type, datetime_precision AS precision
      FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'session'
      ORDER BY ordinal_position
    `;
    const indexes = await prisma.$queryRaw`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = current_schema() AND tablename = 'session'
    `;

    expect(columns).toEqual([
      { name: "sid", type: "character varying", precision: null },
      { name: "sess", type: "json", precision: null },
      { name: "expire", type: "timestamp without time zone", precision: 6 },
    ]);
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          indexname: "session_pkey",
          indexdef: expect.stringContaining("(sid)"),
        }),
        expect.objectContaining({
          indexname: "IDX_session_expire",
          indexdef: expect.stringContaining("(expire)"),
        }),
      ]),
    );
  });

  it("grava e lê uma sessão válida", async () => {
    await saveSession("sessao-ativa", new Date(Date.now() + 60_000));

    expect(await loadSession("sessao-ativa")).toMatchObject({ userId });
    expect(await findSessions()).toEqual([
      expect.objectContaining({ sid: "sessao-ativa", sess: expect.objectContaining({ userId }) }),
    ]);
  });

  it("ignora sessão vencida mesmo antes da limpeza do store", async () => {
    await saveSession("sessao-expirada", new Date(Date.now() - 60_000));

    expect(await findSessions()).toHaveLength(1);
    expect(await loadSession("sessao-expirada")).toBeUndefined();
  });

  it("deixa o visitante da vitrine sem cookie e sem linha de sessão", async () => {
    const response = await request(buildTestApp()).get("/").expect(200);

    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(await findSessions()).toEqual([]);
  });

  it("renova o cookie e o expire pelo touch do store sem regravar sess", async () => {
    const account = await createUser();
    const fixture = buildSessionFixture(false, account.id);
    const started = await request(fixture).post("/criar-sessao").expect(204);
    const cookie = sessionCookie(started);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).not.toContain("; Secure");

    const [original] = await findSessions();
    if (!original) throw new Error("A sessão precisa ser gravada no PostgreSQL.");
    const expiresSoon = new Date(Date.now() + 60_000);
    await prisma.$executeRaw`UPDATE "session" SET expire = ${expiresSoon} WHERE sid = ${original.sid}`;

    const [cookiePair] = cookie.split(";", 1);
    if (!cookiePair) throw new Error("O cookie de sessão precisa de nome e valor.");
    const response = await request(buildTestApp()).get("/").set("Cookie", cookiePair).expect(200);
    expect(sessionCookie(response)).toMatch(/^vp\.sid=/);

    const [renewed] = await findSessions();
    if (!renewed) throw new Error("A sessão renovada precisa continuar no PostgreSQL.");
    expect(renewed.sid).toBe(original.sid);
    expect(renewed.sess).toEqual(original.sess);
    expect(Math.abs(renewed.expire.getTime() - (Date.now() + sevenDaysMs))).toBeLessThan(5000);
  });

  it("exige HTTPS para emitir o cookie quando Secure está habilitado", async () => {
    const fixture = buildSessionFixture(true);
    const http = await request(fixture).post("/criar-sessao").expect(204);
    expect(http.headers["set-cookie"]).toBeUndefined();

    const https = await request(fixture)
      .post("/criar-sessao")
      .set("X-Forwarded-Proto", "https")
      .expect(204);
    expect(sessionCookie(https)).toContain("; Secure");
  });
});
