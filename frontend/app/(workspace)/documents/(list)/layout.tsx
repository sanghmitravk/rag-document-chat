import { requireSession } from "@/lib/session";

export default async function DocumentsLayout({ children }: { children: React.ReactNode }) {
  await requireSession("/documents");
  return children;
}
