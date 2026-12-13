import { RegisterPage } from "@/components/auth-form";
import { redirectIfSignedIn } from "@/lib/session";

export default async function Page() {
  await redirectIfSignedIn();
  return <RegisterPage />;
}
