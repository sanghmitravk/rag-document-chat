import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/errors";
import { hashPassword, verifyPassword } from "./session";
import { runPendingCleanups } from "../storage/cleanupService";

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(72),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(72),
});

const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
});

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
};

function presentUser(user: PublicUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

export const authValidators = { registerSchema, loginSchema, profileSchema };

export async function register(input: z.infer<typeof registerSchema>) {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new AppError(409, "An account with this email already exists.", "EMAIL_IN_USE");
  }

  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
    },
  });

  return presentUser(user);
}

export async function login(input: z.infer<typeof loginSchema>) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user) {
    throw new AppError(401, "Account not created.", "ACCOUNT_NOT_CREATED");
  }
  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, "Invalid email or password.", "INVALID_CREDENTIALS");
  }
  return presentUser(user);
}

export async function getCurrentUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError(401, "Authentication required.", "UNAUTHORIZED");
  }
  return presentUser(user);
}

export async function updateProfile(userId: string, name: string) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: { name },
  });
  return presentUser(user);
}

export async function deleteAccount(userId: string, confirmEmail: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError(401, "Authentication required.", "UNAUTHORIZED");
  }
  if (user.email !== confirmEmail.trim().toLowerCase()) {
    throw new AppError(400, "Type your email address to confirm account deletion.", "CONFIRMATION_MISMATCH");
  }

  const documents = await prisma.document.findMany({
    where: { userId },
    include: { versions: { select: { storageKey: true } } },
  });
  const keys = [
    ...new Set(documents.flatMap((document) => [document.storageKey, ...document.versions.map((version) => version.storageKey)])),
  ];

  await prisma.$transaction(async (tx) => {
    await tx.document.updateMany({ where: { userId }, data: { activeVersionId: null } });
    if (keys.length > 0) {
      await tx.storageCleanup.createMany({ data: keys.map((storageKey) => ({ storageKey })) });
    }
    await tx.user.delete({ where: { id: userId } });
  });

  const cleanup = await runPendingCleanups();
  if (cleanup.failed.length > 0) {
    throw new AppError(
      500,
      "The account was removed, but some files could not be deleted yet. Cleanup will be retried.",
      "CLEANUP_INCOMPLETE",
    );
  }
}
