import { env } from "../../config/env";
import { BlobFileStorage } from "./blobStorage";
import { LocalFileStorage } from "./localStorage";

export const storage = env.BLOB_READ_WRITE_TOKEN ? new BlobFileStorage() : new LocalFileStorage();
