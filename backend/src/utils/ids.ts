import { z } from "zod";
import { AppError } from "./errors";

export function parseUuid(value: string | undefined, label = "Resource"): string {
  const parsed = z.string().uuid().safeParse(value);
  if (!parsed.success) {
    throw new AppError(404, `${label} not found`, "NOT_FOUND");
  }
  return parsed.data;
}
