import type { ZodType } from "zod";
import { AppError } from "./errors";

export function parseOrThrow<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new AppError(
      400,
      "Check the submitted fields and try again.",
      "VALIDATION_ERROR",
      result.error.flatten().fieldErrors,
    );
  }
  return result.data;
}
