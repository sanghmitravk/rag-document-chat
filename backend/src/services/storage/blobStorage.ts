import { AppError } from "../../utils/errors";
import { assertStorageKey } from "./localStorage";

const access = "private" as const;

async function blobClient() {
  return import("@vercel/blob");
}

export class BlobFileStorage {
  async save(storageKey: string, data: Buffer) {
    assertStorageKey(storageKey);
    const { put } = await blobClient();
    await put(storageKey, data, {
      access,
      addRandomSuffix: false,
      allowOverwrite: true,
    });
  }

  async read(storageKey: string) {
    assertStorageKey(storageKey);
    const { get } = await blobClient();
    const result = await get(storageKey, { access, useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) {
      throw new AppError(404, "Stored file not found.", "FILE_MISSING");
    }
    return Buffer.from(await new Response(result.stream).arrayBuffer());
  }

  async delete(storageKey: string) {
    assertStorageKey(storageKey);
    const { del } = await blobClient();
    await del(storageKey);
  }
}
