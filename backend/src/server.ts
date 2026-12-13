import { createApp } from "./app";
import { env } from "./config/env";
import { logger } from "./utils/logger";
import { runPendingCleanups } from "./services/storage/cleanupService";

const app = createApp();

app.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, "ViralLens API listening");
});

void runPendingCleanups().catch((error) => {
  logger.error({ err: error }, "startup storage cleanup failed");
});
