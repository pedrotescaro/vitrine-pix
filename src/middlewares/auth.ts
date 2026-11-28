/** Carrega a conta da sessão e protege páginas e operações JSON. */
import type { RequestHandler, Response } from "express";
import { AppError } from "../errors/app-error.js";
import type { UserDto } from "../modules/auth/auth.repository.js";
import type { AuthService } from "../modules/auth/auth.service.js";
import { loginPath, safeReturnPath } from "../modules/auth/return-path.js";

declare module "express-serve-static-core" {
  interface Locals {
    currentUser?: UserDto | null;
  }
}

export function loadCurrentUser(auth: AuthService): RequestHandler {
  return async (req, res, next) => {
    const userId = req.session.userId;
    res.locals.currentUser = userId ? await auth.findUser(userId) : null;
    if (userId && !res.locals.currentUser) delete req.session.userId;
    if (res.locals.currentUser) res.set("Cache-Control", "no-store");
    next();
  };
}

/** Devolve a conta já validada pelo middleware ou interrompe a operação protegida. */
export function authenticatedUser(res: Response): UserDto {
  if (!res.locals.currentUser) {
    throw new AppError(401, "unauthenticated", "Entre para continuar.");
  }
  return res.locals.currentUser;
}

export const requireApiAuth: RequestHandler = (_req, res, next) => {
  authenticatedUser(res);
  next();
};

export const requirePageAuth: RequestHandler = (req, res, next) => {
  if (!res.locals.currentUser) {
    const returnPath = req.method === "GET" ? safeReturnPath(req.originalUrl) : null;
    res.redirect(303, loginPath(returnPath));
    return;
  }
  next();
};

export const requireJson: RequestHandler = (req, _res, next) => {
  const mimeType = req.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (mimeType !== "application/json") {
    throw new AppError(415, "unsupported_media_type", "Envie os dados em application/json.");
  }
  next();
};
