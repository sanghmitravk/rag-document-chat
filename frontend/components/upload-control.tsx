"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { UploadCloud } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError, uploadFile } from "@/lib/api";
import type { DocumentItem } from "@/lib/types";
import { Button } from "./ui";

const ACCEPT = ".pdf,.docx,.txt,.md,.markdown,application/pdf,text/plain,text/markdown";
const MAX_BYTES = 10 * 1024 * 1024;

export function UploadControl({
  endpoint = "/api/documents/upload",
  label = "Upload document",
  onUploaded,
}: {
  endpoint?: string;
  label?: string;
  onUploaded?: (document: DocumentItem) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (file: File) => uploadFile(endpoint, file, setProgress) as Promise<DocumentItem>,
    onSuccess: async (document) => {
      setProgress(null);
      await queryClient.invalidateQueries({ queryKey: ["documents"] });
      await queryClient.invalidateQueries({ queryKey: ["stats"] });
      toast.success(
        document.status === "INDEXED" ? "Document indexed" : document.status === "FAILED" ? "Processing failed" : "Upload received",
      );
      onUploaded?.(document);
    },
    onError: (error) => {
      setProgress(null);
      toast.error(error instanceof ApiError ? error.message : "Upload failed");
    },
  });

  function choose(file: File | undefined) {
    if (!file) return;
    const extension = file.name.toLowerCase().split(".").pop();
    if (!extension || !["pdf", "docx", "txt", "md", "markdown"].includes(extension)) {
      toast.error("Upload a PDF, DOCX, TXT, or Markdown file.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("Files must be 10 MB or smaller.");
      return;
    }
    mutation.mutate(file);
  }

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragOver(false);
        choose(event.dataTransfer.files[0]);
      }}
      className={`rounded-2xl border border-dashed p-5 transition ${dragOver ? "border-accent bg-accent-soft" : "border-line bg-white"}`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent-soft text-accent">
            <UploadCloud className="h-5 w-5" />
          </span>
          <div>
            <p className="font-medium">Drop a document here</p>
            <p className="text-sm text-zinc-500">PDF, DOCX, TXT, or Markdown. 10 MB maximum. Files stay private.</p>
          </div>
        </div>
        <Button type="button" variant="secondary" onClick={() => inputRef.current?.click()} loading={mutation.isPending}>
          {label}
        </Button>
      </div>
      {progress != null ? (
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-zinc-100">
          <div className="h-full bg-accent transition-all" style={{ width: `${progress}%` }} />
        </div>
      ) : null}
      <input
        ref={inputRef}
        data-testid="upload-input"
        className="hidden"
        type="file"
        accept={ACCEPT}
        onChange={(event) => {
          choose(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </div>
  );
}
