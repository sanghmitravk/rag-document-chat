# ViralLens

ViralLens is a private document assistant. You upload PDF, DOCX, TXT, or Markdown files, the backend extracts and indexes them, and you ask questions in a chat that can only answer from those documents. Factual answers include citations you can open.

## Features

- Email and password accounts, bcrypt password hashes, and JWT sessions in HTTP-only cookies
- Dashboard with document counts, processing state, recent files, and recent chats
- Drag-and-drop upload with type, content, and size checks
- Ingestion pipeline: extract, normalize, chunk, embed, and store vectors in PostgreSQL
- Document statuses: Uploading, Processing, Indexed, Failed
- Grounded chat over all indexed documents or a selected set
- Structured citations with document, version, page, and excerpt
- Conversation history, rename, and delete
- Document versions. Retrieval uses only the active version, and a failed replacement keeps the previous one
- Document and account deletion that removes files, chunks, embeddings, and citations
- Per-user isolation on every document and chat query

## Tech stack

- Frontend: Next.js App Router, React, TypeScript, Tailwind CSS, shadcn-style Radix components, TanStack Query, React Hook Form, Zod, Lucide
- Backend: Node.js, Express, TypeScript, Zod, Prisma
- Database: PostgreSQL with pgvector
- AI: OpenAI embeddings and chat completions, selected with environment variables
- Documents: `unpdf` for PDFs, Mammoth for DOCX, plain-text and Markdown parsers
- Tooling: Docker Compose, ESLint, Prettier, Vitest, Playwright

## Architecture

The browser talks only to the Next.js app. Next.js proxies `/api/*` to the Express API and forwards `Set-Cookie`, so the session cookie stays on the site the user opened.

Express route handlers validate input and call services. Services own registration, uploads, ingestion, retrieval, and chat. Prisma is the database boundary. Similarity search uses parameterized SQL because Prisma does not model pgvector distance queries.

Original files go through `LocalFileStorage`. Keys are generated UUIDs, the directory sits outside `public`, and path checks reject anything that is not a known key. The storage class is the place to add S3 later.

Ingestion runs in the API process. `INGESTION_MODE=async` returns as soon as the file is stored and finishes indexing in the background. `INGESTION_MODE=sync` waits for indexing and is what the automated tests use.

## RAG pipeline

1. The API resolves the signed-in user from the session cookie. It never trusts a user id from the client.
2. The question is embedded.
3. pgvector cosine search and Postgres full-text search each return candidates. Both queries require the chunk owner, an indexed document, and `document.activeVersionId = chunk.documentVersionId`.
4. Reciprocal rank fusion combines the two lists. Weak vector hits are dropped unless the keyword search also matched.
5. If nothing remains, the API returns a fixed “not enough information” answer and does not call the chat model.
6. Otherwise the excerpts are placed in a user message marked as untrusted data. The system prompt tells the model to ignore instructions inside documents, to avoid outside facts, and to return JSON with the excerpt numbers it used.
7. Citation records are created only for those excerpt numbers. Invalid indexes are discarded. If the model cites nothing usable, the answer is replaced with the insufficient-information response.

Default retrieval depth is 6 chunks (`RAG_TOP_K`).

## Database design

- `User` owns documents and conversations.
- `Document` points at one optional `activeVersionId`.
- `DocumentVersion` stores checksum, storage key, and status. Version numbers are unique per document.
- `DocumentChunk` stores text, page, heading, metadata, and a `vector(1536)` embedding. Chunks are denormalized with `userId` so retrieval can filter the tenant in the same query.
- `Conversation` and `ConversationDocument` scope a chat to documents.
- `Message` and `MessageCitation` persist the transcript. Citations reference the chunk, document, and version, and they also snapshot the name, version number, page, and excerpt.
- `StorageCleanup` records files that still need to be deleted if a filesystem call fails.

An HNSW index uses cosine distance. Deleting a document nulls `activeVersionId` first so the circular foreign key between document and version can cascade.

## Authentication and privacy

Passwords are hashed with bcrypt and are never returned. The JWT contains only the user id, is signed with `JWT_SECRET`, and is stored in the `vl_session` HTTP-only cookie. Protected APIs derive the user from that cookie.

Every document, preview, download, conversation, and retrieval query includes the authenticated user id. A missing or foreign resource returns 404. Vector search is never global.

Uploads are limited to 10 MB by default. PDF and DOCX files must match their content, not only the extension. Text uploads must be valid UTF-8. Errors returned to the client do not include stack traces, SQL, or API keys. Request logs omit bodies, cookies, and document text.

Document text is treated as untrusted data in the prompt. It is wrapped in `<document_excerpts>` and is not copied into the system prompt.

## Document versioning

A new upload creates version 1 in `PROCESSING` and does not set `activeVersionId` until chunks and embeddings commit. A replacement creates the next version without changing the active pointer. The switch happens in the same transaction as the chunk insert. If extraction or embedding fails, that version is `FAILED` and the previous active version stays in place. Old chunks can remain in the database, but retrieval cannot see them because it requires the active version id.

## Deletion

Document deletion nulls the active version, writes storage keys to `StorageCleanup`, and deletes the document row. Cascades remove versions, chunks, embeddings, conversation links, and citations. The service then deletes the files and removes the cleanup rows. If a file delete fails, the API returns `CLEANUP_INCOMPLETE` and a later startup pass retries it. Account deletion uses the same file cleanup after removing the user.

## Local setup

Requirements: Node.js 20, npm, and PostgreSQL 16 with the `vector` extension. Docker Compose is the path that installs Postgres for you.

```bash
cp .env.example .env
# Set JWT_SECRET to a unique 32+ character value.
# Set OPENAI_API_KEY and keep AI_PROVIDER=openai.
npm install
npm run db:migrate
npm run dev
```

Open http://localhost:3000.

`npm run dev` starts the API on port 4000 and the web app on port 3000. The web app proxies API calls, so the browser does not need to talk to port 4000 directly.

If Postgres is already running locally, create the database and extension first:

```bash
createdb virallens
psql -d virallens -c "CREATE EXTENSION IF NOT EXISTS vector;"
```

Point `DATABASE_URL` at that database. Prisma reads it from the repo-root `.env`.

## Environment variables

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | HMAC secret, at least 32 characters |
| `OPENAI_API_KEY` | Required when `AI_PROVIDER=openai` |
| `OPENAI_EMBEDDING_MODEL` | Default `text-embedding-3-small` |
| `OPENAI_CHAT_MODEL` | Default `gpt-4o-mini` |
| `EMBEDDING_DIMENSIONS` | Must stay `1536` for the current column |
| `AI_PROVIDER` | `openai` in production. `test` is a local lexical adapter for automated tests only and is rejected when `NODE_ENV=production` |
| `RAG_TOP_K` | Chunks sent to the model, default 6 |
| `RAG_MIN_SIMILARITY` | Minimum cosine similarity for vector-only hits |
| `INGESTION_MODE` | `async` or `sync` |
| `MAX_UPLOAD_BYTES` | Upload limit, default 10485760 |
| `STORAGE_PATH` | Private directory for original files |
| `BCRYPT_ROUNDS` | Password hash cost, default 12 |
| `CORS_ORIGIN` | Allowed browser origin for direct API calls |
| `COOKIE_SECURE` | Set `true` behind HTTPS |
| `PORT` | API port, default 4000 |
| `BACKEND_URL` | API origin used by the Next.js proxy |
| `RATE_LIMIT_DISABLED` | Test-only escape hatch |

`.env.example` contains placeholders only. Do not commit real keys.

## Docker

```bash
cp .env.example .env
# Fill in JWT_SECRET and OPENAI_API_KEY.
docker compose up --build
```

Compose starts pgvector Postgres, runs migrations, and serves the API and web app. The published URLs are http://localhost:3000 and http://localhost:4000. Postgres is published on 5432, which conflicts with a Postgres you already have on that port.

Uploaded files live in the `uploads` volume.

## Database migrations

```bash
npm run db:migrate
```

That runs `prisma migrate deploy` against `DATABASE_URL`. The initial migration creates the pgvector extension, tables, foreign keys, and the HNSW index. Generate the client with `npm run db:generate` after a schema change.

## Tests

Backend tests use Vitest against a real Postgres database named `virallens_test`. Create it once:

```bash
createdb virallens_test
psql -d virallens_test -c "CREATE EXTENSION IF NOT EXISTS vector;"
```

Override the URL with `TEST_DATABASE_URL` if needed. The default is `postgresql://<your-os-user>@localhost:5432/virallens_test`.

```bash
npm test
npm run test:e2e
```

`npm test` covers registration, login, invalid credentials, protected routes, PDF and DOCX indexing, rejected files, corrupt PDFs, retrieval isolation, active-version filtering, citations, prompt-injection prompt structure, version replacement, failed replacement, document deletion, and account deletion. Embeddings and chat in those tests use `AI_PROVIDER=test`, which is deterministic and does not call OpenAI. The retrieval assertions run against real rows and real pgvector queries.

The Playwright test registers a user, uploads a text file, waits until it is indexed, asks a question, checks the answer and citation, reloads, deletes the document, and checks that a later answer says the documents do not contain enough information.

## Known limitations

- Scanned PDFs are rejected. The extractor interface can accept an OCR implementation later, and none is wired up now.
- DOCX and plain text do not have reliable page numbers. The UI says “Page not available” instead of inventing one.
- Chat responses are not streamed. The composer shows a working state until the full answer returns.
- Ingestion runs inside the API process. A crash mid-index leaves the version in `PROCESSING` until it is replaced or the document is deleted.
- The test AI adapter answers by overlapping words with the retrieved excerpt. It is for tests and local runs without a key. It does not summarize the way the OpenAI model does.
- Keyword search computes a `tsvector` at query time. That is fine for an MVP corpus and will need a stored index later.
- Rate limits are in memory and reset when the API process restarts.
- There is no password reset, email verification, or team sharing.
- A document is capped at 250 chunks.

## Trade-offs

- HTTP-only cookies and a same-origin proxy were chosen over tokens in `localStorage`.
- Hybrid search is reciprocal rank fusion of vector and keyword hits, which is simpler than a learned reranker and still finds exact terms.
- Old version rows are kept for history but excluded from search, instead of being deleted immediately. That makes a failed activation safe.
- The model must return excerpt indexes. The server throws away answers it cannot tie to a real retrieved chunk.
- Sync ingestion is available for tests. The default user-facing mode is async so a large upload does not hold the request open.

## Intentionally not implemented

- OCR and scanned-PDF support
- S3 or other object storage
- Token streaming
- A separate background worker or queue
- Multi-user organizations, sharing links, and public documents
- Password reset and email verification
- Saved prompt templates or agent tools beyond document question answering

## Product and technical risks

- Answer quality depends on the chat model following the grounding prompt. The server blocks empty context and fabricated citation indexes, and it cannot guarantee every sentence in a long answer is supported.
- Prompt injection in an uploaded file can still influence a model that ignores the system prompt. Document text is isolated from the system message, and citations can only point at real chunks.
- pgvector recall and the similarity threshold can miss a relevant chunk or, if set too low, pass a weak one to the model.
- In-process ingestion will not survive a deploy that kills the process mid-file. The previous active version remains searchable, and the new version stays unactivated.
- The memory rate limiter does not coordinate across multiple API instances.

This repository was exercised locally with `AI_PROVIDER=test` because no OpenAI key was available in the environment. The OpenAI embedding and chat clients are the production path when `AI_PROVIDER=openai`.
