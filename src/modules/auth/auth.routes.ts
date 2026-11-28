/** Entradas HTTP de conta. API e páginas compartilham validação e serviço. */
import { Router, type Request, type RequestHandler, type Response } from "express";
import type { z } from "zod";
import { AppError } from "../../errors/app-error.js";
import { requireApiAuth, requireJson, requirePageAuth } from "../../middlewares/auth.js";
import type { CsrfProtection } from "../../middlewares/csrf.js";
import type { AuthLimiters } from "../../middlewares/rate-limit.js";
import type { UserDto } from "./auth.repository.js";
import { loginSchema, logoutSchema, registerSchema } from "./auth.schemas.js";
import type { AuthService } from "./auth.service.js";
import { safeReturnPath } from "./return-path.js";
import { endSession, prepareAnonymousSession, startAuthenticatedSession } from "./session.js";

export function createAuthApiRoutes(auth: AuthService, limits: AuthLimiters): Router {
  const router = Router();
  router.post("/register", requireJson, limits.register, async (req, res) => {
    const user = await auth.register(registerSchema.parse(req.body));
    await startAuthenticatedSession(req, user.id);
    res.status(201).set("Cache-Control", "no-store").json({ user });
  });
  router.post("/login", requireJson, limits.login, async (req, res) => {
    const user = await auth.login(loginSchema.parse(req.body));
    await startAuthenticatedSession(req, user.id);
    res.set("Cache-Control", "no-store").json({ user });
  });
  router.post("/logout", requireJson, requireApiAuth, async (req, res) => {
    logoutSchema.parse(req.body);
    await endSession(req, res);
    res.status(204).end();
  });
  router.get("/me", requireApiAuth, (_req, res) => {
    res.json({ user: res.locals.currentUser });
  });
  return router;
}

type AuthPage = "register" | "login";
interface FormError {
  status: number;
  fields?: Record<string, string[] | undefined>;
  message?: string;
}

function fieldValue(value: unknown, length: number): string {
  return typeof value === "string" ? value.slice(0, length) : "";
}

export function createAuthPagesRoutes(
  auth: AuthService,
  limits: AuthLimiters,
  csrf: CsrfProtection,
): Router {
  const router = Router();

  function renderForm(
    req: Request,
    res: Response,
    page: AuthPage,
    body: Record<string, unknown> = {},
    error?: FormError,
  ) {
    csrf.prepareToken(req, res);
    res
      .status(error?.status ?? 200)
      .set("Cache-Control", "no-store")
      .render(`pages/${page}`, {
        pageTitle: page === "register" ? "Criar conta" : "Entrar",
        form: {
          name: fieldValue(body.name, 100),
          email: fieldValue(body.email, 254),
          next: safeReturnPath(body.next),
        },
        formError: error,
      });
  }

  function submitForm<T>(
    page: AuthPage,
    schema: z.ZodType<T>,
    authenticate: (input: T) => Promise<UserDto>,
  ): RequestHandler {
    return async (req, res) => {
      const body = req.body as Record<string, unknown> | undefined;
      const result = schema.safeParse(body);
      if (!result.success) {
        renderForm(req, res, page, body, {
          status: 422,
          fields: result.error.flatten().fieldErrors,
        });
        return;
      }

      try {
        const user = await authenticate(result.data);
        await startAuthenticatedSession(req, user.id);
      } catch (error) {
        if (
          !(error instanceof AppError) ||
          (error.code !== "invalid_credentials" && error.code !== "email_taken")
        )
          throw error;
        const fieldErrors = error.code === "email_taken" ? { email: [error.message] } : undefined;
        renderForm(req, res, page, body, {
          status: error.status,
          fields: fieldErrors,
          message: fieldErrors ? undefined : error.message,
        });
        return;
      }

      csrf.clearCookie(res);
      res.redirect(303, (page === "login" ? safeReturnPath(body?.next) : null) ?? "/");
    };
  }

  router.get("/cadastro", async (req, res) => {
    await prepareAnonymousSession(req);
    renderForm(req, res, "register");
  });
  router.get("/entrar", async (req, res) => {
    await prepareAnonymousSession(req);
    renderForm(req, res, "login", { next: req.query.next });
  });
  router.post(
    "/cadastro",
    csrf.protect,
    limits.register,
    submitForm("register", registerSchema, (input) => auth.register(input)),
  );
  router.post(
    "/entrar",
    csrf.protect,
    limits.login,
    submitForm("login", loginSchema, (input) => auth.login(input)),
  );
  router.post("/sair", csrf.protect, requirePageAuth, async (req, res) => {
    await endSession(req, res);
    csrf.clearCookie(res);
    res.redirect(303, "/");
  });
  return router;
}
