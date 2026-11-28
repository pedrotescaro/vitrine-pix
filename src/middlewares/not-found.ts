/**
 * Responde 404 para qualquer rota que nenhum router tratou.
 * Fica registrado depois de todas as rotas e antes do `errorHandler`.
 */
import type { RequestHandler } from "express";
import { errors } from "../errors/app-error.js";

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(errors.notFound());
};
