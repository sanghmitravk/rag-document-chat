import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const SESSION_COOKIE = "vl_session";

async function hasSession() {
  const jar = await cookies();
  return Boolean(jar.get(SESSION_COOKIE)?.value);
}

export async function requireSession(nextPath: string) {
  if (!(await hasSession())) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
}

export async function redirectIfSignedIn() {
  if (await hasSession()) {
    redirect("/dashboard");
  }
}
