import fs from "fs";
import { createRequire } from "module";
import path from "path";
import { z } from "zod";

const envFiles = [path.resolve(process.cwd(), ".env"), path.resolve(process.cwd(), "../.env")].filter((file) =>
  fs.existsSync(file),
);

// Vercel injects process.env and does not include this package in the function.
if (envFiles.length > 0) {
  const dotenv = createRequire(__filename)("dotenv") as typeof import("dotenv");
  for (const file of envFiles) {
    dotenv.config({ path: file, override: false });
  }
}

const booleanFromEnv = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((value) => (value === undefined ? fallback : value === "true"));

const production = process.env.NODE_ENV === "production";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  COOKIE_SECURE: booleanFromEnv(production),
  TRUST_PROXY: booleanFromEnv(production),
  STORAGE_PATH: z.string().default("./storage"),
  BLOB_READ_WRITE_TOKEN: z.string().optional().default(""),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
  AI_PROVIDER: z.enum(["openai", "test"]).default("openai"),
  OPENAI_API_KEY: z.string().optional().default(""),
  OPENAI_EMBEDDING_MODEL: z.string().default("text-embedding-3-small"),
  OPENAI_CHAT_MODEL: z.string().default("gpt-4o-mini"),
  EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(1536),
  RAG_TOP_K: z.coerce.number().int().min(1).max(20).default(6),
  RAG_MIN_SIMILARITY: z.coerce.number().min(0).max(1).default(0.2),
  INGESTION_MODE: z.enum(["sync", "async"]).default("async"),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  LOG_LEVEL: z.string().default("info"),
  RATE_LIMIT_DISABLED: booleanFromEnv(false),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  throw new Error(`Invalid environment configuration: ${JSON.stringify(parsed.error.flatten().fieldErrors)}`);
}

export const env = parsed.data;

if (env.NODE_ENV === "production" && env.AI_PROVIDER !== "openai") {
  throw new Error("AI_PROVIDER must be openai in production");
}

if (env.AI_PROVIDER === "openai" && env.OPENAI_API_KEY.length < 20 && env.NODE_ENV !== "test") {
  throw new Error("OPENAI_API_KEY is required when AI_PROVIDER=openai");
}

if (env.EMBEDDING_DIMENSIONS !== 1536) {
  throw new Error("EMBEDDING_DIMENSIONS must be 1536 to match the pgvector column");
}
