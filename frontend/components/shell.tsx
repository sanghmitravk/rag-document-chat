"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Dialog from "@radix-ui/react-dialog";
import { FileText, LayoutDashboard, LogOut, MessageSquarePlus, MessagesSquare, Settings, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ApiError, api } from "@/lib/api";
import type { ConversationSummary, User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { Button } from "./ui";

const nav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/documents", label: "Documents", icon: FileText },
  { href: "/chat", label: "Chat", icon: MessagesSquare },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ConversationSummary | null>(null);
  const user = useQuery({ queryKey: ["me"], queryFn: () => api<User>("/api/auth/me"), retry: false });
  const conversations = useQuery({
    queryKey: ["conversations"],
    queryFn: () => api<ConversationSummary[]>("/api/chat/conversations"),
    enabled: Boolean(user.data),
  });
  const removeConversation = useMutation({
    mutationFn: (id: string) => api(`/api/chat/conversations/${id}`, { method: "DELETE" }),
    onSuccess: async (_data, id) => {
      setPendingDelete(null);
      queryClient.removeQueries({ queryKey: ["conversation", id] });
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
      await queryClient.invalidateQueries({ queryKey: ["stats"] });
      if (pathname === `/chat/${id}`) router.push("/chat");
      toast.success("Conversation deleted");
    },
    onError: (reason) => {
      toast.error(reason instanceof ApiError ? reason.message : "Could not delete the conversation.");
    },
  });

  if (user.isError) {
    router.replace("/login");
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }

  const sidebar = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between px-4 py-4">
        <Logo href="/dashboard" />
        <button className="text-sm text-zinc-500 lg:hidden" onClick={() => setOpen(false)} type="button">
          Close
        </button>
      </div>
      <nav className="shrink-0 space-y-1 px-3">
        {nav.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className={cn(
                "flex items-center gap-2 rounded-lg px-3 py-2 text-sm",
                active ? "bg-accent-soft font-medium text-accent" : "text-zinc-600 hover:bg-zinc-100",
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-6 flex shrink-0 items-center justify-between px-4">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-400">Recent chats</p>
        <Link href="/chat" className="text-zinc-400 hover:text-accent" aria-label="New conversation">
          <MessageSquarePlus className="h-4 w-4" />
        </Link>
      </div>
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
        <ul className="space-y-1" aria-label="Recent chats">
          {(conversations.data ?? []).map((conversation) => (
            <li key={conversation.id} className="flex items-center gap-1">
              <Link
                href={`/chat/${conversation.id}`}
                onClick={() => setOpen(false)}
                className={cn(
                  "min-w-0 flex-1 truncate rounded-lg px-3 py-2 text-sm",
                  pathname === `/chat/${conversation.id}` ? "bg-zinc-100 text-ink" : "text-zinc-600 hover:bg-zinc-50",
                )}
              >
                {conversation.title}
              </Link>
              <button
                type="button"
                className="shrink-0 rounded-md p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                aria-label={`Delete ${conversation.title}`}
                onClick={() => setPendingDelete(conversation)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
        {conversations.data?.length === 0 ? <p className="px-3 text-sm text-zinc-400">No conversations yet.</p> : null}
      </div>
      <div className="shrink-0 border-t border-line p-3">
        <p className="truncate px-2 text-sm font-medium">{user.data?.name ?? "Account"}</p>
        <p className="truncate px-2 text-xs text-zinc-500">{user.data?.email}</p>
        <button
          type="button"
          onClick={() => void logout()}
          className="mt-2 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-zinc-600 hover:bg-zinc-100"
        >
          <LogOut className="h-4 w-4" />
          Log out
        </button>
      </div>
    </div>
  );

  return (
    <div className="h-screen overflow-hidden bg-mist lg:grid lg:grid-cols-[250px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
      <aside className="hidden h-full min-h-0 overflow-hidden border-r border-line bg-white lg:block">{sidebar}</aside>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button className="absolute inset-0 bg-zinc-900/30" onClick={() => setOpen(false)} type="button" aria-label="Close menu" />
          <aside className="relative z-10 h-full min-h-0 w-[260px] overflow-hidden bg-white shadow-card">{sidebar}</aside>
        </div>
      ) : null}
      <div className="flex h-full min-w-0 flex-col">
        <div className="flex items-center gap-3 border-b border-line bg-white px-4 py-3 lg:hidden">
          <button type="button" className="text-sm font-medium" onClick={() => setOpen(true)}>
            Menu
          </button>
          <Logo href="/dashboard" />
        </div>
        <div className="min-h-0 flex-1 overflow-auto">{children}</div>
      </div>
      <Dialog.Root open={Boolean(pendingDelete)} onOpenChange={(next) => { if (!next && !removeConversation.isPending) setPendingDelete(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-zinc-900/40" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(100%-2rem,420px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-line bg-white p-5 shadow-card">
            <Dialog.Title className="text-base font-semibold">Delete conversation?</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-zinc-600">
              This permanently deletes “{pendingDelete?.title}”, including its messages and citations.
            </Dialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <Dialog.Close asChild>
                <Button type="button" variant="secondary" disabled={removeConversation.isPending}>
                  Cancel
                </Button>
              </Dialog.Close>
              <Button
                type="button"
                variant="danger"
                loading={removeConversation.isPending}
                onClick={() => {
                  if (pendingDelete) removeConversation.mutate(pendingDelete.id);
                }}
              >
                Delete
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
