"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { DashboardStats } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { UploadControl } from "@/components/upload-control";
import { Card, Skeleton, StatusBadge } from "@/components/ui";

export default function DashboardPage() {
  const stats = useQuery({
    queryKey: ["stats"],
    queryFn: () => api<DashboardStats>("/api/dashboard/stats"),
    refetchInterval: (query) => ((query.state.data?.processingCount ?? 0) > 0 ? 2000 : false),
  });
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<{ name: string }>("/api/auth/me") });
  const data = stats.data;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">Welcome{me.data ? `, ${me.data.name.split(" ")[0]}` : ""}</h1>
        <p className="mt-1 text-sm text-zinc-500">Upload a document, then ask questions that stay tied to the source.</p>
      </div>
      {stats.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : stats.isError ? (
        <Card className="p-5 text-sm">
          <p>Could not load the dashboard.</p>
          <button className="mt-2 text-accent" type="button" onClick={() => void stats.refetch()}>
            Retry
          </button>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Documents" value={data?.documentCount ?? 0} />
          <Stat label="Indexed" value={data?.indexedCount ?? 0} />
          <Stat label="Processing" value={data?.processingCount ?? 0} />
        </div>
      )}
      <UploadControl />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Recent documents</h2>
            <Link href="/documents" className="text-sm text-accent">View all</Link>
          </div>
          <div className="mt-4 space-y-3">
            {data?.recentDocuments.length ? (
              data.recentDocuments.map((document) => (
                <Link key={document.id} href={`/documents/${document.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2 hover:bg-zinc-50">
                  <span className="truncate text-sm">{document.name}</span>
                  <StatusBadge status={document.latestVersion?.status ?? document.status} />
                </Link>
              ))
            ) : (
              <p className="text-sm text-zinc-500">No documents yet. Upload a PDF or text file to get started.</p>
            )}
          </div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Recent conversations</h2>
            <Link href="/chat" className="text-sm text-accent">Open chat</Link>
          </div>
          <div className="mt-4 space-y-3">
            {data?.recentConversations.length ? (
              data.recentConversations.map((conversation) => (
                <Link key={conversation.id} href={`/chat/${conversation.id}`} className="block rounded-xl border border-line px-3 py-2 text-sm hover:bg-zinc-50">
                  <span className="block truncate">{conversation.title}</span>
                  <span className="text-xs text-zinc-500">{formatDate(conversation.updatedAt)}</span>
                </Link>
              ))
            ) : (
              <p className="text-sm text-zinc-500">Conversations you start will show up here.</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-5">
      <p className="text-sm text-zinc-500">{label}</p>
      <p className="mt-1 text-3xl font-semibold">{value}</p>
    </Card>
  );
}
