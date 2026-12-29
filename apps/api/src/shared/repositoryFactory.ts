import type { AppConfig } from "../config/env.js";
import { logger } from "../config/logger.js";
import { PrismaRepository } from "./prismaRepository.js";
import { InMemoryRepository, type CredUpRepository } from "./repository.js";

/**
 * Selects PostgreSQL (Prisma) or in-memory persistence based on PERSISTENCE_MODE:
 * - "memory": always uses InMemoryRepository
 * - "prisma": requires PostgreSQL; throws if unreachable
 * - "auto": probes DATABASE_URL when set, falling back cleanly to InMemoryRepository in local dev
 */
export async function createRepository(config: AppConfig): Promise<CredUpRepository> {
  if (config.persistenceMode === "memory") {
    logger.info("Using InMemoryRepository (PERSISTENCE_MODE=memory).");
    return new InMemoryRepository();
  }

  if (!config.databaseUrl) {
    if (config.persistenceMode === "prisma") {
      throw new Error("PERSISTENCE_MODE=prisma requires DATABASE_URL to be configured.");
    }
    logger.info("DATABASE_URL not set; falling back to InMemoryRepository.");
    return new InMemoryRepository();
  }

  const prismaRepo = new PrismaRepository();
  try {
    await prismaRepo.ping();
    logger.info("Connected to PostgreSQL via PrismaRepository.");
    return prismaRepo;
  } catch (err) {
    await prismaRepo.disconnect().catch(() => {});
    if (config.persistenceMode === "prisma") {
      throw err;
    }
    logger.warn(
      "PostgreSQL is unreachable; falling back to InMemoryRepository for local demo."
    );
    return new InMemoryRepository();
  }
}
