import { ChatScreen } from "@/components/chat-screen";
import { requireSession } from "@/lib/session";

export default async function ConversationPage({ params }: { params: Promise<{ conversationId: string }> }) {
  const { conversationId } = await params;
  await requireSession(`/chat/${conversationId}`);
  return <ChatScreen />;
}
