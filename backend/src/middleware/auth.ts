import type { NextFunction, Request, Response } from "express";
import { SESSION_COOKIE, verifySession } from "../services/auth/session";
import { AppError } from "../utils/errors";

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== "string" || token.length === 0) {
    next(new AppError(401, "Authentication required.", "UNAUTHORIZED"));
    return;
  }

  try {
    req.userId = verifySession(token);
    next();
  } catch {
    next(new AppError(401, "Authentication required.", "UNAUTHORIZED"));
  }
}
