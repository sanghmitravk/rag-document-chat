import { Prisma } from "@prisma/client";
import type { ErrorRequestHandler } from "express";
import multer from "multer";
import { env } from "../config/env";
import { logger } from "../utils/logger";
import { AppError } from "../utils/errors";

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
    return;
  }

  if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
    res.status(413).json({
      error: {
        code: "FILE_TOO_LARGE",
        message: `File exceeds the ${env.MAX_UPLOAD_BYTES} byte upload limit.`,
      },
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    res.status(409).json({
      error: {
        code: "CONFLICT",
        message: "That record already exists.",
      },
    });
    return;
  }

  logger.error({ err, method: req.method, path: req.path }, "unhandled request error");
  res.status(500).json({
    error: {
      code: "INTERNAL",
      message: "Something went wrong.",
    },
  });
};
