"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { UploadControl } from "@/components/upload-control";
import { Card, Skeleton, StatusBadge } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import type { DocumentItem, DocumentVersion, PreviewChunk } from "@/lib/types";
import { fileKind, formatBytes, formatDate } from "@/lib/utils";

type Preview = {
  document: DocumentItem;
  version: { id: string; versionNumber: number; status: string; pageCount: number | null } | null;
  chunks: PreviewChunk[];
};

export default function DocumentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const preview = useQuery({
    queryKey: ["document", params.id],
    queryFn: () => api<Preview>(`/api/documents/${params.id}/preview`),
    refetchInterval: (query) => {
      const status = query.state.data?.document.latestVersion?.status;
      return status === "PROCESSING" || status === "UPLOADING" ? 2000 : false;
    },
  });
  const versions = useQuery({
    queryKey: ["versions", params.id],
    queryFn: () => api<DocumentVersion[]>(`/api/documents/${params.id}/versions`),
  });
  const remove = useMutation({
    mutationFn: () => api(`/api/documents/${params.id}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast.success("Document deleted");
      await queryClient.invalidateQueries({ queryKey: ["documents"] });
      router.push("/documents");
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : "Delete failed"),
  });

  if (preview.isLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 p-6">
        <Skeleton className="h-10" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  if (preview.isError || !preview.data) {
    return (
      <div className="p-6 text-sm">
        Document not found.
        <Link className="ml-2 text-accent" href="/documents">Back</Link>
      </div>
    );
  }

  const document = preview.data.document;
  const grouped = new Map<string, PreviewChunk[]>();
  for (const chunk of preview.data.chunks) {
    const key = chunk.pageNumber == null ? "Page not available" : `Page ${chunk.pageNumber}`;
    grouped.set(key, [...(grouped.get(key) ?? []), chunk]);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/documents" className="text-sm text-accent">Documents</Link>
          <h1 className="mt-1 text-2xl font-semibold">{document.name}</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {fileKind(document.mimeType, document.name)} · {formatBytes(document.fileSize)} · Uploaded {formatDate(document.createdAt)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={document.latestVersion?.status ?? document.status} />
          <a className="rounded-lg border border-line bg-white px-3 py-2 text-sm" href={`/api/documents/${document.id}/file`}>Download</a>
          <button
            type="button"
            className="rounded-lg bg-rose-600 px-3 py-2 text-sm text-white"
            onClick={() => {
              if (confirm("Delete this document and its indexed content?")) remove.mutate();
            }}
          >
            Delete
          </button>
        </div>
      </div>
      {document.errorMessage ? <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{document.errorMessage}</p> : null}
      <Card className="grid gap-4 p-5 sm:grid-cols-3">
        <Info label="Active version" value={document.activeVersion ? `v${document.activeVersion.versionNumber}` : "None"} />
        <Info label="Pages" value={preview.data.version?.pageCount ?? "Not available"} />
        <Info label="Chunks" value={String(preview.data.chunks.length)} />
      </Card>
      <div>
        <h2 className="font-semibold">Replace with a new version</h2>
        <p className="mb-3 text-sm text-zinc-500">The current version stays searchable until the new one indexes successfully.</p>
        <UploadControl
          endpoint={`/api/documents/${document.id}/versions`}
          label="Upload new version"
          onUploaded={() => {
            void queryClient.invalidateQueries({ queryKey: ["document", document.id] });
            void queryClient.invalidateQueries({ queryKey: ["versions", document.id] });
          }}
        />
      </div>
      <Card className="p-5">
        <h2 className="font-semibold">Version history</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {(versions.data ?? []).map((version) => (
            <li key={version.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2">
              <span>v{version.versionNumber}{version.active ? " · active" : ""}</span>
              <StatusBadge status={version.status} />
            </li>
          ))}
        </ul>
      </Card>
      <Card className="p-5">
        <h2 className="font-semibold">Extracted content</h2>
        {preview.data.chunks.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">No indexed text yet. Processing must finish before excerpts appear.</p>
        ) : (
          <div className="mt-4 space-y-5">
            {[...grouped.entries()].map(([page, chunks]) => (
              <section key={page}>
                <h3 className="text-sm font-medium text-zinc-500">{page}</h3>
                {chunks.map((chunk) => (
                  <article id={`chunk-${chunk.id}`} key={chunk.id} className="mt-2 rounded-xl bg-mist p-3 text-sm leading-6">
                    {chunk.sectionHeading ? <p className="mb-1 text-xs font-medium text-accent">{chunk.sectionHeading}</p> : null}
                    {chunk.content}
                  </article>
                ))}
              </section>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-zinc-400">{label}</p>
      <p className="mt-1 font-medium">{value}</p>
    </div>
  );
}
