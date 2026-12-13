"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Card, Field, Input } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import type { User } from "@/lib/types";

export default function SettingsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useQuery({ queryKey: ["me"], queryFn: () => api<User>("/api/auth/me") });
  const [name, setName] = useState<string | null>(null);
  const [confirmEmail, setConfirmEmail] = useState("");

  const save = useMutation({
    mutationFn: () =>
      api<User>("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ name: (name ?? user.data?.name ?? "").trim() }),
      }),
    onSuccess: async () => {
      toast.success("Profile updated");
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : "Update failed"),
  });

  const remove = useMutation({
    mutationFn: () => api("/api/auth/account", { method: "DELETE", body: JSON.stringify({ confirmEmail }) }),
    onSuccess: () => {
      toast.success("Account deleted");
      router.replace("/");
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : "Account deletion failed"),
  });

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-6">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-zinc-500">Profile, session, and account deletion.</p>
      </div>
      <Card className="space-y-4 p-5">
        <h2 className="font-semibold">Profile</h2>
        <Field label="Name">
          <Input value={name ?? user.data?.name ?? ""} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Email">
          <Input value={user.data?.email ?? ""} disabled />
        </Field>
        <Button type="button" onClick={() => save.mutate()} loading={save.isPending}>Save profile</Button>
      </Card>
      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">Session</h2>
        <p className="text-sm text-zinc-500">Logging out clears the secure session cookie on this browser.</p>
        <Button type="button" variant="secondary" onClick={() => void logout()}>Log out</Button>
      </Card>
      <Card className="space-y-3 border-rose-200 p-5">
        <h2 className="font-semibold text-rose-700">Delete account</h2>
        <p className="text-sm text-zinc-600">This removes your documents, embeddings, conversations, and stored files. Type your email to confirm.</p>
        <Field label="Confirm email">
          <Input data-testid="confirm-email" value={confirmEmail} onChange={(event) => setConfirmEmail(event.target.value)} placeholder={user.data?.email} />
        </Field>
        <Button
          type="button"
          variant="danger"
          loading={remove.isPending}
          onClick={() => {
            if (confirmEmail.trim().toLowerCase() !== user.data?.email) {
              toast.error("Type your account email to confirm.");
              return;
            }
            remove.mutate();
          }}
        >
          Delete account
        </Button>
      </Card>
    </div>
  );
}
