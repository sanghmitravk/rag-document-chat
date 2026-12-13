import type { Request } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { env } from "../config/env";

function buildLimiter(max: number, windowMs: number) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.RATE_LIMIT_DISABLED,
    keyGenerator: (req: Request) => {
      if (req.userId) return req.userId;
      return ipKeyGenerator(req.ip ?? "127.0.0.1");
    },
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests. Try again later.",
        },
      });
    },
  });
}

export const authRateLimit = buildLimiter(20, 15 * 60 * 1000);
export const uploadRateLimit = buildLimiter(30, 60 * 60 * 1000);
export const chatRateLimit = buildLimiter(40, 10 * 60 * 1000);
