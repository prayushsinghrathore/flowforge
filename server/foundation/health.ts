import type { Express, RequestHandler } from "express";
import { createConnection } from "mysql2/promise";
import { databaseUrlFromEnvironment } from "../_core/databaseConfig";

export const healthPayload = () => ({
  status: "ok" as const,
  service: "flowforge",
  apiVersion: "v1",
  phase: 3,
  timestamp: new Date().toISOString(),
});

async function databaseCheck() {
  const databaseUrl = databaseUrlFromEnvironment();
  if (!databaseUrl) return { configured: false, reachable: false };
  try { const connection = await createConnection(databaseUrl); await connection.query("SELECT 1"); await connection.end(); return { configured: true, reachable: true }; } catch { return { configured: true, reachable: false }; }
}

export const readinessPayload = async () => {
  const database = await databaseCheck();
  return {
  status: database.reachable ? "ready" as const : "degraded" as const,
  service: "flowforge",
  checks: {
    databaseConfigured: database.configured,
    databaseReachable: database.reachable,
    executionWorkerEnabled: process.env.FLOWFORGE_EXECUTION_WORKER !== "false",
    triggerSchedulerEnabled: process.env.FLOWFORGE_TRIGGER_SCHEDULER !== "false",
  },
  timestamp: new Date().toISOString(),
  };
};

export const healthHandler: RequestHandler = (_request, response) => {
  response.status(200).json(healthPayload());
};

export const readinessHandler: RequestHandler = async (_request, response) => {
  const payload = await readinessPayload();
  response.status(payload.status === "ready" ? 200 : 503).json(payload);
};

/** Registers the only public REST resource in the Phase 0 foundation. */
export function registerFoundationRoutes(app: Express) {
  app.get("/health", healthHandler);
  app.get("/api/v1/health", healthHandler);
  app.get("/ready", readinessHandler);
  app.get("/api/v1/ready", readinessHandler);
}
