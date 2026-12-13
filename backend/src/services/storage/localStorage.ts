import fs from "fs/promises";
import path from "path";
import { env } from "../../config/env";
import { AppError } from "../../utils/errors";

const ALLOWED_KEY = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|docx|txt|md)$/;

export function assertStorageKey(storageKey: string) {
  if (!storageKey || storageKey.includes("\0") || !ALLOWED_KEY.test(storageKey)) {
    throw new AppError(400, "Invalid storage key.", "INVALID_STORAGE_KEY");
  }
}

export class LocalFileStorage {
  constructor(private readonly root = path.resolve(env.STORAGE_PATH)) {}

  resolve(storageKey: string) {
    assertStorageKey(storageKey);
    const full = path.resolve(this.root, storageKey);
    const rootWithSep = this.root.endsWith(path.sep) ? this.root : `${this.root}${path.sep}`;
    if (!full.startsWith(rootWithSep)) {
      throw new AppError(400, "Invalid storage key.", "INVALID_STORAGE_KEY");
    }
    return full;
  }

  async save(storageKey: string, data: Buffer) {
    const full = this.resolve(storageKey);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, data);
  }

  async read(storageKey: string) {
    try {
      return await fs.readFile(this.resolve(storageKey));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        throw new AppError(404, "Stored file not found.", "FILE_MISSING");
      }
      throw error;
    }
  }

  async delete(storageKey: string) {
    try {
      await fs.unlink(this.resolve(storageKey));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return;
      throw error;
    }
  }
}

export const storage = new LocalFileStorage();
