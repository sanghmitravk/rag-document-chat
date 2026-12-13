import { ChatScreen } from "@/components/chat-screen";
import { requireSession } from "@/lib/session";

export default async function ChatIndexPage() {
  await requireSession("/chat");
  return <ChatScreen />;
}
