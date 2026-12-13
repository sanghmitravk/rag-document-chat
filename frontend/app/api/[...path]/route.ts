import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HOP_BY_HOP = new Set(["connection", "keep-alive", "transfer-encoding", "content-encoding", "content-length"]);

function backendBase(): URL {
  // Bracket access stays dynamic so Next.js does not inline this at build time.
  // Vercel injects BACKEND_URL from the frontend service binding at runtime.
  const configured = process.env["BACKEND_URL"];
  const base = configured && configured.length > 0 ? configured : "http://127.0.0.1:4000";
  return new URL(base.endsWith("/") ? base : `${base}/`);
}

async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const target = new URL(`api/${path.join("/")}${request.nextUrl.search}`, backendBase());
  const headers = new Headers(request.headers);
  headers.delete("host");
  for (const key of HOP_BY_HOP) headers.delete(key);

  const method = request.method;
  const hasBody = method !== "GET" && method !== "HEAD";
  let response: Response;
  try {
    response = await fetch(target, {
      method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: "manual",
    });
  } catch {
    return Response.json({ error: { code: "BACKEND_UNAVAILABLE", message: "The API is unavailable." } }, { status: 502 });
  }

  const outbound = new Headers();
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie" || HOP_BY_HOP.has(key.toLowerCase())) return;
    outbound.set(key, value);
  });
  for (const cookie of response.headers.getSetCookie()) {
    outbound.append("set-cookie", cookie);
  }

  return new Response(response.body, { status: response.status, headers: outbound });
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const PUT = proxy;
export const DELETE = proxy;
