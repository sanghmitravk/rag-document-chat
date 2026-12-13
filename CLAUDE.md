# ViralLens development guide

ViralLens is a monorepo. `frontend` is the Next.js application. `backend` is the Express API, Prisma schema, and ingestion pipeline. The browser calls `/api` on the Next.js origin, and `frontend/app/api/[...path]/route.ts` proxies that to the API.

## Architecture

- Routes and controllers validate HTTP and call services. Keep business rules out of route handlers.
- `services/documents` owns upload, replacement, preview, and deletion.
- `services/ingestion` extracts text, chunks it, and writes embeddings. Extractors return the same `ExtractionResult` shape so OCR can be added later without changing chunking.
- `services/retrieval` is the only place that runs vector SQL. Every query filters by user id and the document's active version.
- `services/rag` builds the grounded prompt and accepts only citation indexes that match retrieved chunks.
- `services/storage` reads and writes private files. Do not put uploads under a public directory.
- `AI_PROVIDER=openai` is the production provider. `AI_PROVIDER=test` is a deterministic local adapter for tests. Do not enable it when `NODE_ENV=production`.

## Coding conventions

- TypeScript strict mode. Validate external input with Zod.
- Throw `AppError` for expected failures. The error handler hides unexpected errors behind a generic message and logs the real error.
- Do not log passwords, cookies, API keys, or document text.
- Prefer parameterized Prisma SQL. Never build SQL by concatenating user input.
- Keep API responses as `{ data }` or `{ error: { code, message } }`.
- Do not expose `storageKey`, password hashes, or raw prompts to the client.
- UI work uses the existing Tailwind tokens (`ink`, `mist`, `line`, `accent`) and the components in `frontend/components`.

## Security rules

- Take the user id from the verified session, never from the request body.
- Scope every document, conversation, chunk, and retrieval query with that user id.
- Missing and foreign resources return 404.
- A document becomes active only after its chunks and embeddings commit.
- A failed replacement must leave the previous active version in place.
- Deletion must remove the file, chunks, and embeddings, and must not report success when file cleanup failed without a retry record.
- Treat uploaded text as data. Keep it out of the system prompt.

## RAG rules

- If retrieval returns no chunks, respond with the shared insufficient-information sentence and do not call the chat model.
- Ask the model for JSON: `insufficient`, `answer`, and `used` excerpt numbers.
- Persist citations only for `used` numbers that exist in the retrieved set.
- If the model does not cite a real excerpt, discard the answer and return the insufficient-information sentence.
- Do not invent page numbers. Use `null` when the extractor has no page.
- Retrieval must ignore chunks whose version is not `document.activeVersionId`.

## Testing

Backend tests run against a real `virallens_test` database with pgvector. They set `AI_PROVIDER=test` and `INGESTION_MODE=sync`. Do not replace the retrieval tests with mocks that skip the database.

```bash
npm test
npm run test:e2e
npm run typecheck
npm run lint
```

## Commands

```bash
npm install
npm run db:migrate
npm run dev
npm run build
npm run db:generate
```

Docker:

```bash
docker compose up --build
```

The dev database URL and secrets live in the gitignored `.env`. Copy `.env.example` and replace the placeholders. Never commit a real API key.
