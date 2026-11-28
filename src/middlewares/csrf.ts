/** Protege os formulários com um token vinculado à sessão que os renderizou. */
import { doubleCsrf } from "csrf-csrf";
import type { Request, RequestHandler, Response } from "express";
import { AppError } from "../errors/app-error.js";

declare module "express-serve-static-core" {
  interface Locals {
    csrfToken?: string;
  }
}

export function createCsrfProtection(secret: string, secure: boolean) {
  const cookieName = secure ? "__Host-vp.csrf" : "vp.csrf";
  const cookieOptions = { path: "/", httpOnly: true, sameSite: "lax" as const, secure };
  const { doubleCsrfProtection, invalidCsrfTokenError, generateCsrfToken } = doubleCsrf({
    getSecret: () => secret,
    getSessionIdentifier: (req) => req.sessionID,
    cookieName,
    cookieOptions,
    getCsrfTokenFromRequest: (req) => {
      const body = req.body as { _csrf?: unknown } | undefined;
      const token = body?._csrf;
      return typeof token === "string" ? token : undefined;
    },
  });

  function prepareToken(req: Request, res: Response): void {
    if (res.locals.csrfToken) return;
    // cookie-parser pode interpretar cookies com prefixo j: como objetos.
    const cookies = req.cookies as Record<string, unknown>;
    if (typeof cookies[cookieName] !== "string") delete cookies[cookieName];
    res.locals.csrfToken = generateCsrfToken(req, res);
  }

  const protect: RequestHandler = (req, res, next) => {
    doubleCsrfProtection(req, res, (error?: unknown) => {
      if (error === invalidCsrfTokenError) {
        next(
          new AppError(
            403,
            "invalid_csrf_token",
            "O formulário perdeu a validade. Abra a página novamente e tente de novo.",
          ),
        );
        return;
      }
      next(error);
    });
  };

  return {
    prepareToken,
    protect,
    clearCookie: (res: Response) => res.clearCookie(cookieName, cookieOptions),
  };
}

export type CsrfProtection = ReturnType<typeof createCsrfProtection>;
