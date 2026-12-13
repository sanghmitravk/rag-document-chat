import { requireSession } from "@/lib/session";

export default async function DocumentLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireSession(`/documents/${id}`);
  return children;
}
