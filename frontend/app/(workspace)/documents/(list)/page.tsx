"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { UploadControl } from "@/components/upload-control";
import { Card, Skeleton, StatusBadge } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import type { DocumentItem, DocumentStatus } from "@/lib/types";
import { fileKind, formatBytes, formatDate } from "@/lib/utils";

const filters: Array<DocumentStatus | "ALL"> = ["ALL", "INDEXED", "PROCESSING", "FAILED"];

export default function DocumentsPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<DocumentStatus | "ALL">("ALL");
  const queryClient = useQueryClient();
  const documents = useQuery({
    queryKey: ["documents", search, status],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (status !== "ALL") params.set("status", status);
      const query = params.toString();
      return api<DocumentItem[]>(`/api/documents${query ? `?${query}` : ""}`);
    },
    refetchInterval: (query) => (query.state.data?.some((document) => document.latestVersion?.status === "PROCESSING" || document.status === "PROCESSING") ? 2000 : false),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/documents/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast.success("Document deleted");
      await queryClient.invalidateQueries({ queryKey: ["documents"] });
      await queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : "Delete failed"),
  });

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Documents</h1>
          <p className="text-sm text-zinc-500">Search, filter, and manage private uploads.</p>
        </div>
      </div>
      <UploadControl />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search documents"
            className="h-10 w-full rounded-lg border border-line bg-white pl-9 pr-3 text-sm outline-none focus:border-accent"
          />
        </div>
        <div className="flex gap-2">
          {filters.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setStatus(item)}
              className={`rounded-full px-3 py-1 text-xs font-medium ${status === item ? "bg-ink text-white" : "bg-white text-zinc-600 border border-line"}`}
            >
              {item === "ALL" ? "All" : item.charAt(0) + item.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>
      <Card className="overflow-hidden">
        {documents.isLoading ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : documents.isError ? (
          <div className="p-5 text-sm">
            Could not load documents.
            <button className="ml-2 text-accent" type="button" onClick={() => void documents.refetch()}>Retry</button>
          </div>
        ) : documents.data?.length === 0 ? (
          <div className="p-10 text-center">
            <p className="font-medium">No documents match</p>
            <p className="mt-1 text-sm text-zinc-500">Upload a file or change the filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-line text-xs uppercase tracking-wide text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Uploaded</th>
                  <th className="px-4 py-3 font-medium">Size</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Version</th>
                  <th className="px-4 py-3 font-medium" />
                </tr>
              </thead>
              <tbody>
                {documents.data?.map((document) => (
                  <tr key={document.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3">
                      <Link href={`/documents/${document.id}`} className="font-medium hover:text-accent">{document.name}</Link>
                    </td>
                    <td className="px-4 py-3 text-zinc-500">{fileKind(document.mimeType, document.name)}</td>
                    <td className="px-4 py-3 text-zinc-500">{formatDate(document.createdAt)}</td>
                    <td className="px-4 py-3 text-zinc-500">{formatBytes(document.fileSize)}</td>
                    <td className="px-4 py-3"><StatusBadge status={document.latestVersion?.status ?? document.status} /></td>
                    <td className="px-4 py-3">v{document.activeVersion?.versionNumber ?? document.latestVersion?.versionNumber ?? 1}</td>
                    <td className="px-4 py-3 text-right">
                      <DropdownMenu.Root>
                        <DropdownMenu.Trigger asChild>
                          <button type="button" className="rounded-md p-1 hover:bg-zinc-100" aria-label={`Actions for ${document.name}`}>
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Portal>
                          <DropdownMenu.Content className="z-20 min-w-40 rounded-xl border border-line bg-white p-1 shadow-card">
                            <DropdownMenu.Item asChild>
                              <Link className="block rounded-lg px-3 py-2 text-sm outline-none hover:bg-zinc-50" href={`/documents/${document.id}`}>View</Link>
                            </DropdownMenu.Item>
                            <DropdownMenu.Item asChild>
                              <a className="block rounded-lg px-3 py-2 text-sm outline-none hover:bg-zinc-50" href={`/api/documents/${document.id}/file`}>Download</a>
                            </DropdownMenu.Item>
                            <DropdownMenu.Item
                              className="cursor-pointer rounded-lg px-3 py-2 text-sm text-rose-600 outline-none hover:bg-rose-50"
                              onSelect={() => {
                                if (confirm(`Delete ${document.name}? This removes the file, chunks, and embeddings.`)) {
                                  remove.mutate(document.id);
                                }
                              }}
                            >
                              Delete
                            </DropdownMenu.Item>
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu.Root>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {remove.isPending ? <p className="text-sm text-zinc-500">Deleting…</p> : null}
    </div>
  );
}
