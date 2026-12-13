import { defineConfig } from "vitest/config";

const databaseUser = process.env.USER || "postgres";
const databaseUrl =
  process.env.TEST_DATABASE_URL ??
  `postgresql://${databaseUser}@localhost:5432/virallens_test?schema=public`;

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./tests/globalSetup.ts"],
    setupFiles: ["./tests/setup.ts"],
    fileParallelism: false,
    hookTimeout: 60000,
    testTimeout: 60000,
    env: {
      NODE_ENV: "test",
      DATABASE_URL: databaseUrl,
      JWT_SECRET: "test-jwt-secret-test-jwt-secret-32chars",
      AI_PROVIDER: "test",
      INGESTION_MODE: "sync",
      BCRYPT_ROUNDS: "4",
      MAX_UPLOAD_BYTES: "200000",
      STORAGE_PATH: "./storage-test",
      RATE_LIMIT_DISABLED: "true",
      LOG_LEVEL: "silent",
      CORS_ORIGIN: "http://localhost:3000",
      COOKIE_SECURE: "false",
      EMBEDDING_DIMENSIONS: "1536",
      RAG_TOP_K: "6",
      RAG_MIN_SIMILARITY: "0.15",
      PORT: "4000",
    },
  },
});
