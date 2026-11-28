/** Configura o middleware e o store PostgreSQL usados pelas sessões do Express. */
import connectPgSimple from "connect-pg-simple";
import type { Request, RequestHandler, Response } from "express";
import session, { type Store } from "express-session";
import type { Logger } from "../../lib/logger.js";

const PgStore = connectPgSimple(session);
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_COOKIE_NAME = "vp.sid";

declare module "express-session" {
  interface SessionData {
    userId?: string;
    csrfReady?: true;
  }
}

function cookieOptions(secure: boolean) {
  return { path: "/", httpOnly: true, sameSite: "lax" as const, secure };
}

export interface SessionDependencies {
  store: Store;
  secret: string;
  secureCookies: boolean;
}

export function createSessionStore(databaseUrl: string, logger: Logger) {
  const store = new PgStore({
    conString: databaseUrl,
    // A tabela existe por migração, antes de o servidor aceitar requisições.
    createTableIfMissing: false,
    ttl: SESSION_MAX_AGE_MS / 1000,
    errorLog: () => logger.error("falha na manutenção das sessões do PostgreSQL"),
  });

  return {
    store,
    // O método é assíncrono no pacote instalado, embora os tipos declarem void.
    close: () => Promise.resolve(store.close()),
  };
}

export function createSessionMiddleware({
  store,
  secret,
  secureCookies,
}: SessionDependencies): RequestHandler {
  return session({
    name: SESSION_COOKIE_NAME,
    secret,
    store,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { ...cookieOptions(secureCookies), maxAge: SESSION_MAX_AGE_MS },
  });
}

function updateSession(req: Request, operation: "save" | "regenerate" | "destroy"): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session[operation]((error?: Error) => (error ? reject(error) : resolve()));
  });
}

export async function prepareAnonymousSession(req: Request): Promise<void> {
  if (req.session.userId || req.session.csrfReady) return;
  req.session.csrfReady = true;
  await updateSession(req, "save");
}

export async function startAuthenticatedSession(req: Request, userId: string): Promise<void> {
  await updateSession(req, "regenerate");
  req.session.userId = userId;
  await updateSession(req, "save");
}

export async function endSession(req: Request, res: Response): Promise<void> {
  const secure = req.session.cookie.secure === true;
  await updateSession(req, "destroy");
  res.clearCookie(SESSION_COOKIE_NAME, cookieOptions(secure));
}
