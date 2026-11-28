/** Exercita cadastro, entrada e saída HTML com sessão e formulários reais. */
import request from "supertest";
import { expect, it } from "vitest";
import {
  buildTestApp,
  createUser,
  getCsrfToken,
  prisma,
  readCsrfToken as readCsrf,
  TEST_USER_PASSWORD,
} from "./helpers.js";

const registration = { name: "Ana Rosa", email: "ana@example.test", password: TEST_USER_PASSWORD };

it("persiste sessão anônima no primeiro formulário e valida CSRF no cadastro", async () => {
  const agent = request.agent(buildTestApp());
  const page = await agent.get("/cadastro").expect(200);
  const csrf = readCsrf(page.text);
  expect(page.text).toContain('autocomplete="new-password"');
  expect(await prisma.session.count()).toBe(1);
  const rejected = await agent
    .post("/cadastro")
    .set("Accept", "text/html")
    .type("form")
    .send({ ...registration, _csrf: "invalido" })
    .expect(403);
  expect(rejected.type).toBe("text/html");
  await agent
    .post("/cadastro")
    .type("form")
    .send({ ...registration, _csrf: csrf })
    .expect(303)
    .expect("Location", "/");
  await agent.get("/api/v1/auth/me").expect(200);
});

it("reexibe erros de campo e valores escapados sem repor a senha", async () => {
  const agent = request.agent(buildTestApp());
  const page = await agent.get("/cadastro").expect(200);
  const csrf = readCsrf(page.text);
  const invalid = await agent
    .post("/cadastro")
    .type("form")
    .send({ name: "Ana <Rosa>", email: registration.email, password: "SenhaInvalida", _csrf: csrf })
    .expect(422);
  expect(invalid.text).toContain("Ana &lt;Rosa&gt;");
  expect(invalid.text).toMatch(/aria-describedby="password-error"/);
  expect(invalid.text).toContain('aria-invalid="true"');
  expect(invalid.text).not.toContain("SenhaInvalida");
  expect(readCsrf(invalid.text)).toBe(csrf);
});

it("preserva o retorno interno no login e descarta um retorno externo enviado no POST", async () => {
  const user = await createUser();
  const credentials = { email: user.email, password: TEST_USER_PASSWORD };
  const app = buildTestApp();
  const internal = request.agent(app);
  const path = "/produtos/ebook?q=um%20dois&pagina=1";
  const form = await internal.get("/entrar").query({ next: path }).expect(200);
  expect(form.text).toContain('name="next"');
  expect(form.text).toContain("&amp;pagina=1");
  await internal
    .post("/entrar")
    .type("form")
    .send({ ...credentials, next: path, _csrf: readCsrf(form.text) })
    .expect(303)
    .expect("Location", path);

  const external = request.agent(app);
  const externalForm = await external.get("/entrar").query({ next: "//outro.example" }).expect(200);
  expect(externalForm.text).not.toContain("outro.example");
  await external
    .post("/entrar")
    .type("form")
    .send({ ...credentials, next: "/a/..//outro.example", _csrf: readCsrf(externalForm.text) })
    .expect(303)
    .expect("Location", "/");
});

it("compartilha o limite de login entre página e API com e-mail normalizado", async () => {
  const user = await createUser();
  const app = buildTestApp();
  const agent = request.agent(app);
  const csrf = await getCsrfToken(agent, "/entrar");
  for (let i = 0; i < 5; i += 1) {
    if (i % 2 === 0) {
      await agent
        .post("/entrar")
        .type("form")
        .send({ email: user.email.toUpperCase(), password: "errada", _csrf: csrf })
        .expect(401);
    } else {
      await agent
        .post("/api/v1/auth/login")
        .send({ email: user.email, password: "errada" })
        .expect(401);
    }
  }
  await agent
    .post("/api/v1/auth/login")
    .send({ email: ` ${user.email} `, password: "errada" })
    .expect(429);
});

it("muda a navegação com login, rejeita o CSRF anterior e só encerra por POST válido", async () => {
  const user = await createUser({ name: "Ana <Rosa>" });
  const agent = request.agent(buildTestApp());
  const home = await agent.get("/").expect(200);
  expect(home.text).toContain('href="/entrar"');
  expect(home.text).toContain('href="/cadastro"');
  const form = await agent.get("/entrar").expect(200);
  const previousCsrf = readCsrf(form.text);
  await agent
    .post("/entrar")
    .set("Accept", "text/html")
    .type("form")
    .send({ email: user.email, password: TEST_USER_PASSWORD })
    .expect(403);
  await agent
    .post("/entrar")
    .type("form")
    .send({ email: user.email, password: TEST_USER_PASSWORD, _csrf: previousCsrf })
    .expect(303);
  const authenticated = await agent.get("/").expect(200);
  expect(authenticated.text).toContain("Olá, Ana &lt;Rosa&gt;");
  expect(authenticated.text).toMatch(/method="post" action="\/sair"/);
  const currentCsrf = readCsrf(authenticated.text);
  expect(currentCsrf).not.toBe(previousCsrf);
  await agent.get("/sair").expect(404);
  await agent.post("/sair").type("form").send({ _csrf: previousCsrf }).expect(403);
  await agent.get("/api/v1/auth/me").expect(200);
  await agent
    .post("/sair")
    .type("form")
    .send({ _csrf: currentCsrf })
    .expect(303)
    .expect("Location", "/");
  await agent.get("/api/v1/auth/me").expect(401);
});
