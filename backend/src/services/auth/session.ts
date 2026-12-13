import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import type { CookieOptions, Response } from "express";
import { env } from "../../config/env";
import { AppError } from "../../utils/errors";

export const SESSION_COOKIE = "vl_session";

const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: "lax",
  path: "/",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

export function signSession(userId: string) {
  return jwt.sign({ sub: userId }, env.JWT_SECRET, { expiresIn: "7d" });
}

export function verifySession(token: string) {
  const payload = jwt.verify(token, env.JWT_SECRET);
  if (typeof payload === "string" || typeof payload.sub !== "string") {
    throw new AppError(401, "Authentication required.", "UNAUTHORIZED");
  }
  return payload.sub;
}

export function setSessionCookie(res: Response, userId: string) {
  res.cookie(SESSION_COOKIE, signSession(userId), cookieOptions);
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: "/",
  });
}

let dummyHash: Promise<string> | null = null;

export function hashPassword(password: string) {
  return bcrypt.hash(password, env.BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, passwordHash: string | null) {
  const hash = passwordHash ?? (await getDummyHash());
  const matches = await bcrypt.compare(password, hash);
  return Boolean(passwordHash) && matches;
}

function getDummyHash() {
  dummyHash ??= bcrypt.hash("viral-lens-dummy-password", env.BCRYPT_ROUNDS);
  return dummyHash;
}
