import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";
import { logger } from "./config/logger.js";
import { createRepository } from "./shared/repositoryFactory.js";

async function bootstrap() {
  const config = loadConfig();
  const repository = await createRepository(config);
  const app = createApp({ repository });

  const server = app.listen(config.port, () => {
    logger.info(
      {
        port: config.port,
        persistenceMode: repository.mode,
        corsOrigin: config.corsOrigin,
      },
      "CredUp API server listening"
    );
  });

  const shutdown = async () => {
    server.close();
    await repository.disconnect();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

void bootstrap().catch((err) => {
  logger.error({ err }, "Failed to start CredUp API server");
  process.exit(1);
});
