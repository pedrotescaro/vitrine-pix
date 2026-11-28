/** Verifica as rotas JSON de conta, sessão e limites com PostgreSQL de teste. */
import request from "supertest";
import { expect, it } from "vitest";
import { buildTestApp, createUser, loginAgent, prisma, TEST_USER_PASSWORD } from "./helpers.js";

const signup = { name: " Ana Rosa ", email: " ANA@EXAMPLE.TEST ", password: TEST_USER_PASSWORD };
const cookiePattern = /^vp\.sid=/;

function sessionCookiePair(headers: unknown): string | undefined {
  if (!Array.isArray(headers)) return undefined;
  const cookie: unknown = headers.find(
    (value: unknown) => typeof value === "string" && cookiePattern.test(value),
  );
  return typeof cookie === "string" ? cookie.split(";", 1)[0] : undefined;
}

it("cadastra, inicia sessão e devolve somente os dados públicos", async () => {
  const agent = request.agent(buildTestApp());
  const result = await agent
    .post("/api/v1/auth/register")
    .send({ ...signup, userId: "ignorado" })
    .expect(201);
  expect(result.body).toEqual({
    user: { id: expect.any(String), name: "Ana Rosa", email: "ana@example.test" },
  });
  expect(result.headers["set-cookie"]).toEqual([expect.stringMatching(cookiePattern)]);
  expect(result.headers["set-cookie"]).toEqual([expect.stringContaining("HttpOnly; SameSite=Lax")]);
  const account = await prisma.user.findUniqueOrThrow({ where: { email: "ana@example.test" } });
  expect(account.passwordHash).not.toBe(TEST_USER_PASSWORD);
  expect(result.body.user.id).toBe(account.id);
  await agent.get("/api/v1/auth/me").expect(200, result.body);
});

it("impede e-mail duplicado mesmo em cadastros simultâneos com caixa diferente", async () => {
  const app = buildTestApp();
  const [first, second] = await Promise.all([
    request(app).post("/api/v1/auth/register").send(signup),
    request(app)
      .post("/api/v1/auth/register")
      .send({ ...signup, email: "ana@example.test" }),
  ]);
  expect([first.status, second.status].sort()).toEqual([201, 409]);
  expect((first.status === 409 ? first : second).body.error.code).toBe("email_taken");
  expect(await prisma.user.count()).toBe(1);
});

it("usa o mesmo erro para senha errada ou conta inexistente e aceita credenciais válidas", async () => {
  const user = await createUser();
  const agent = request.agent(buildTestApp());
  const wrong = await agent
    .post("/api/v1/auth/login")
    .send({ email: user.email, password: "errada" })
    .expect(401);
  await agent
    .post("/api/v1/auth/login")
    .send({ email: "ausente@example.test", password: "errada" })
    .expect(401, wrong.body);
  expect(wrong.body).toEqual({
    error: { code: "invalid_credentials", message: "E-mail ou senha inválidos.", details: [] },
  });
  const logged = await loginAgent(buildTestApp(), { email: user.email.toUpperCase() });
  await logged
    .get("/api/v1/auth/me")
    .expect(200, { user: { id: user.id, name: user.name, email: user.email } });
});

it("regenera a sessão no login e torna ambos os cookies antigos inúteis após sair", async () => {
  const user = await createUser();
  const app = buildTestApp();
  const agent = request.agent(app);
  const page = await agent.get("/entrar").expect(200);
  const previous = sessionCookiePair(page.headers["set-cookie"]);
  const login = await agent
    .post("/api/v1/auth/login")
    .send({ email: user.email, password: TEST_USER_PASSWORD })
    .expect(200);
  const current = sessionCookiePair(login.headers["set-cookie"]);
  expect(previous).toBeDefined();
  expect(current).toBeDefined();
  expect(current).not.toBe(previous);
  if (!previous || !current) throw new Error("Cookies de sessão não encontrados.");
  expect(await prisma.session.count()).toBe(1);
  const stored = await prisma.session.findFirstOrThrow();
  expect(stored.sess).toEqual({ cookie: expect.any(Object), userId: user.id });
  await request(app).get("/api/v1/auth/me").set("Cookie", previous).expect(401);
  const logout = await agent.post("/api/v1/auth/logout").send({}).expect(204);
  expect(logout.headers["set-cookie"]).toEqual(
    expect.arrayContaining([expect.stringMatching(/^vp\.sid=;/)]),
  );
  expect(await prisma.session.count()).toBe(0);
  await request(app).get("/api/v1/auth/me").set("Cookie", current).expect(401);
});

it("exige application/json nos três POSTs e mantém o erro para JSON inválido", async () => {
  const app = buildTestApp();
  for (const route of ["register", "login", "logout"]) {
    const result = await request(app)
      .post(`/api/v1/auth/${route}`)
      .type("form")
      .send(signup)
      .expect(415);
    expect(result.body.error.code).toBe("unsupported_media_type");
  }
  await request(app)
    .post("/api/v1/auth/login")
    .set("Content-Type", "application/json; charset=iso-8859-1")
    .send("{}")
    .expect(415);
  await request(app).post("/api/v1/auth/login").type("json").send("{invalid").expect(400);
  await request(app).post("/api/v1/auth/logout").send({}).expect(401);
  await request(app).get("/api/v1/auth/me").expect(401);
});

it("limita o cadastro por IP independentemente do e-mail", async () => {
  const app = buildTestApp();
  for (let i = 0; i < 5; i += 1) {
    await request(app)
      .post("/api/v1/auth/register")
      .send({ ...signup, email: `pessoa${i}@example.test`, name: "x" })
      .expect(400);
  }
  const limited = await request(app).post("/api/v1/auth/register").send(signup).expect(429);
  expect(limited.body.error.code).toBe("rate_limited");
});

it("ignora IP enviado em cabeçalho na configuração padrão de acesso direto", async () => {
  const user = await createUser();
  const app = buildTestApp();
  for (let i = 1; i <= 6; i += 1) {
    await request(app)
      .post("/api/v1/auth/login")
      .set("X-Forwarded-For", `192.0.2.${i}`)
      .send({ email: user.email, password: "errada" })
      .expect(i === 6 ? 429 : 401);
  }
});
