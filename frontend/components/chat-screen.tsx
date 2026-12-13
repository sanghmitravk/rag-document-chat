"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError, api } from "@/lib/api";
import type { ChatMessage, Citation, ConversationDetail, DocumentItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const suggestions = [
  "What are the main obligations in this document?",
  "What dates, amounts, or notice periods are specified?",
  "Summarize the key points.",
  "What exceptions or risks are mentioned?",
];

export function ChatScreen() {
  const params = useParams<{ conversationId?: string }>();
  const conversationId = params.conversationId;
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<"all" | "selected">("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [activeCitation, setActiveCitation] = useState<Citation | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const documents = useQuery({
    queryKey: ["documents", "indexed"],
    queryFn: () => api<DocumentItem[]>("/api/documents?status=INDEXED"),
  });
  const conversation = useQuery({
    queryKey: ["conversation", conversationId],
    queryFn: () => api<ConversationDetail>(`/api/chat/conversations/${conversationId}`),
    enabled: Boolean(conversationId),
  });

  useEffect(() => {
    const ids = conversation.data?.documentIds ?? [];
    if (ids.length === 0) return;
    setScope("selected");
    setSelected(ids);
  }, [conversation.data]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [conversation.data?.messages.length]);

  const send = useMutation({
    mutationFn: (content: string) =>
      api<{ userMessage: ChatMessage; assistantMessage: ChatMessage }>(`/api/chat/conversations/${conversationId}/messages`, {
        method: "POST",
        body: JSON.stringify({
          content,
          ...(scope === "selected" ? { documentIds: selected } : { documentIds: [] }),
        }),
      }),
    onSuccess: async (result) => {
      setDraft("");
      setError(null);
      setActiveCitation(result.assistantMessage.citations[0] ?? null);
      await queryClient.invalidateQueries({ queryKey: ["conversation", conversationId] });
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
    onError: (reason) => {
      const message = reason instanceof ApiError ? reason.message : "The answer could not be generated.";
      setError(message);
      toast.error(message);
    },
  });

  const rename = useMutation({
    mutationFn: (title: string) => api(`/api/chat/conversations/${conversationId}`, { method: "PATCH", body: JSON.stringify({ title }) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["conversation", conversationId] });
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });

  const indexed = documents.data ?? [];
  const canSend = draft.trim().length > 1 && !send.isPending && (scope === "all" || selected.length > 0);
  const messages = conversation.data?.messages ?? [];
  const empty = messages.length === 0;

  const helper = useMemo(() => {
    if (scope === "selected" && selected.length === 0) return "Select at least one document, or search all indexed documents.";
    if (indexed.length === 0) return "Upload and index a document before asking a question.";
    return scope === "all" ? "Searching all indexed documents" : `Searching ${selected.length} selected document${selected.length === 1 ? "" : "s"}`;
  }, [indexed.length, scope, selected.length]);

  if (!conversationId) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-semibold">Start a conversation</h1>
          <p className="mt-2 text-sm text-zinc-500">Ask about one document or everything you have indexed. Answers stay attached to their sources.</p>
          <NewChatButton />
        </div>
      </div>
    );
  }

  return (
    <div className="grid h-full min-h-0 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-h-0 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-line bg-white px-5 py-3">
          <div>
            <button
              type="button"
              className="text-left text-sm font-semibold"
              onClick={() => {
                const title = prompt("Rename conversation", conversation.data?.title ?? "");
                if (title && title.trim()) rename.mutate(title.trim());
              }}
            >
              {conversation.data?.title ?? "Conversation"}
            </button>
            <p className="text-xs text-zinc-500">{helper}</p>
          </div>
          <NewChatButton compact />
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-auto px-4 py-5">
          {conversation.isLoading ? <p className="text-sm text-zinc-500">Loading conversation…</p> : null}
          {conversation.isError ? (
            <p className="text-sm">
              Could not load this conversation.
              <button className="ml-2 text-accent" type="button" onClick={() => void conversation.refetch()}>Retry</button>
            </p>
          ) : null}
          {empty && !conversation.isLoading ? (
            <div className="mx-auto max-w-xl pt-8 text-center">
              <h2 className="text-xl font-semibold">What do you want to know?</h2>
              <p className="mt-2 text-sm text-zinc-500">Suggested questions use only your uploaded documents.</p>
              <div className="mt-5 grid gap-2">
                {suggestions.map((question) => (
                  <button
                    key={question}
                    type="button"
                    className="rounded-xl border border-line bg-white px-4 py-3 text-left text-sm hover:border-accent"
                    onClick={() => setDraft(question)}
                  >
                    {question}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {messages.map((message) => (
            <article key={message.id} className={cn("mx-auto flex max-w-3xl", message.role === "USER" ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-6", message.role === "USER" ? "bg-accent text-white" : "border border-line bg-white")} data-testid={message.role === "ASSISTANT" ? "assistant-message" : "user-message"}>
                {message.role === "ASSISTANT" ? <p className="mb-1 text-xs font-medium text-zinc-400">ViralLens</p> : null}
                <p className="whitespace-pre-wrap">{message.content}</p>
                {message.citations.length > 0 ? (
                  <div className="mt-3 space-y-2">
                    <p className={cn("text-xs font-medium", message.role === "USER" ? "text-indigo-100" : "text-zinc-500")}>Sources</p>
                    {message.citations.map((citation) => (
                      <button
                        key={citation.id}
                        type="button"
                        data-testid="citation"
                        onClick={() => setActiveCitation(citation)}
                        className="block w-full rounded-lg bg-mist px-3 py-2 text-left text-xs text-ink hover:bg-accent-soft"
                      >
                        {citation.documentName} — {citation.pageNumber == null ? "Page not available" : `Page ${citation.pageNumber}`} · v{citation.versionNumber}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </article>
          ))}
          {send.isPending ? (
            <div className="mx-auto max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-2xl border border-line bg-white px-4 py-3 text-sm text-zinc-500">
                <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
                Looking through your documents…
              </div>
            </div>
          ) : null}
          {error ? (
            <div className="mx-auto max-w-3xl rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
              <button type="button" className="ml-3 font-medium underline" onClick={() => draft.trim() && send.mutate(draft.trim())}>
                Retry
              </button>
            </div>
          ) : null}
          <div ref={bottomRef} />
        </div>
        <form
          className="border-t border-line bg-white p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSend) return;
            send.mutate(draft.trim());
          }}
        >
          <div className="mx-auto max-w-3xl space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="inline-flex items-center gap-2">
                <input type="radio" checked={scope === "all"} onChange={() => setScope("all")} />
                All indexed documents
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="radio" checked={scope === "selected"} onChange={() => setScope("selected")} />
                Selected documents
              </label>
            </div>
            {scope === "selected" ? (
              <div className="flex max-h-24 flex-wrap gap-2 overflow-auto">
                {indexed.map((document) => (
                  <label key={document.id} className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 text-xs">
                    <input
                      type="checkbox"
                      checked={selected.includes(document.id)}
                      onChange={(event) => {
                        setSelected((current) =>
                          event.target.checked ? [...current, document.id] : current.filter((id) => id !== document.id),
                        );
                      }}
                    />
                    {document.name}
                  </label>
                ))}
                {indexed.length === 0 ? <p className="text-xs text-zinc-500">No indexed documents yet.</p> : null}
              </div>
            ) : null}
            <div className="flex items-end gap-2">
              <textarea
                data-testid="chat-input"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    if (canSend) send.mutate(draft.trim());
                  }
                }}
                rows={2}
                placeholder="Ask about your documents"
                className="min-h-12 flex-1 resize-none rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-accent"
              />
              <button data-testid="send-message" className="h-10 rounded-lg bg-accent px-4 text-sm font-medium text-white disabled:opacity-50" disabled={!canSend} type="submit">
                Send
              </button>
            </div>
          </div>
        </form>
      </div>
      <aside className="hidden min-h-0 border-l border-line bg-white xl:block">
        <SourcePanel citation={activeCitation} />
      </aside>
      {activeCitation ? (
        <div className="border-t border-line bg-white p-4 xl:hidden">
          <SourcePanel citation={activeCitation} />
        </div>
      ) : null}
    </div>
  );
}

function SourcePanel({ citation }: { citation: Citation | null }) {
  if (!citation) {
    return <div className="p-5 text-sm text-zinc-500">Citations you open will show the source excerpt, document, version, and page here.</div>;
  }
  return (
    <div className="flex h-full flex-col p-5">
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-400">Source preview</p>
      <h2 className="mt-2 font-semibold">{citation.documentName}</h2>
      <p className="mt-1 text-sm text-zinc-500">
        Version {citation.versionNumber} · {citation.pageNumber == null ? "Page not available" : `Page ${citation.pageNumber}`}
      </p>
      <blockquote className="mt-4 flex-1 overflow-auto rounded-xl bg-mist p-3 text-sm leading-6">{citation.excerpt}</blockquote>
      <Link href={`/documents/${citation.documentId}#chunk-${citation.chunkId ?? ""}`} className="mt-4 text-sm font-medium text-accent">
        Open document
      </Link>
    </div>
  );
}

function NewChatButton({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: () => api<{ id: string }>("/api/chat/conversations", { method: "POST", body: JSON.stringify({}) }),
    onSuccess: async (conversation) => {
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
      router.push(`/chat/${conversation.id}`);
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : "Could not start a chat"),
  });
  return (
    <button type="button" data-testid="new-chat" onClick={() => create.mutate()} className={cn("rounded-lg bg-accent text-sm font-medium text-white", compact ? "px-3 py-2" : "mt-5 px-4 py-2")}>
      New conversation
    </button>
  );
}
