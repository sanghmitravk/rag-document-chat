import { prisma } from "../../lib/prisma";
import { logger } from "../../utils/logger";
import { storage } from "./localStorage";

export async function runPendingCleanups() {
  const tasks = await prisma.storageCleanup.findMany({
    orderBy: { createdAt: "asc" },
    take: 100,
  });
  const failed: string[] = [];

  for (const task of tasks) {
    try {
      await storage.delete(task.storageKey);
      await prisma.storageCleanup.delete({ where: { id: task.id } });
    } catch (error) {
      failed.push(task.storageKey);
      logger.error({ err: error, storageKey: task.storageKey }, "storage cleanup failed");
      await prisma.storageCleanup.update({
        where: { id: task.id },
        data: {
          attempts: { increment: 1 },
          lastError: "File cleanup failed",
        },
      });
    }
  }

  return { failed };
}
