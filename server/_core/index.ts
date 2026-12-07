import "dotenv/config";
import "./databaseBootstrap";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { registerFoundationRoutes } from "../foundation/health";
import { registerWorkflowRoutes } from "../workflows/routes";
import { registerExecutionRoutes } from "../executions/routes";
import { registerIdentityRoutes } from "../identity/routes";
import { registerWorkspaceRoutes } from "../identity/workspaceRoutes";
import { identityApiErrorHandler } from "../identity/errorHandler";
import { registerOperationsRoutes, operationsApiErrorHandler } from "../operations/routes";
import { OperationsService } from "../operations/service";
import { credentialReferenceApiErrorHandler, registerCredentialReferenceRoutes } from "../credentials/routes";
import { aiProviderApiErrorHandler, registerAiProviderRoutes } from "../ai-providers/routes";
import { ExecutionWorker } from "../executions/worker";
import { registerTriggerRoutes } from "../triggers/routes";
import { TriggerService } from "../triggers/service";
import { registerObservabilityRoutes, requestMetrics } from "../foundation/observability";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  app.disable("x-powered-by");
  app.use(requestMetrics);
  app.use((_request, response, next) => {
    response.setHeader("x-content-type-options", "nosniff");
    response.setHeader("x-frame-options", "DENY");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("permissions-policy", "camera=(), microphone=(), geolocation=()");
    if (process.env.NODE_ENV === "production") response.setHeader("strict-transport-security", "max-age=31536000; includeSubDomains");
    next();
  });
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  registerStorageProxy(app);
  registerOAuthRoutes(app);
  registerFoundationRoutes(app);
  registerObservabilityRoutes(app);
  registerIdentityRoutes(app);
  const operations = new OperationsService();
  const triggers = new TriggerService();
  registerWorkspaceRoutes(app, undefined, operations);
  registerWorkflowRoutes(app, undefined, operations);
  registerExecutionRoutes(app, undefined, operations);
  registerTriggerRoutes(app, triggers, { eventWriter: operations });
  registerOperationsRoutes(app, operations);
  registerCredentialReferenceRoutes(app, undefined, { eventWriter: operations });
  registerAiProviderRoutes(app, undefined, undefined, { eventWriter: operations });
  const localRuntimeEnabled = process.env.NODE_ENV !== "production";
  if ((process.env.DATABASE_URL || localRuntimeEnabled) && process.env.FLOWFORGE_EXECUTION_WORKER !== "false") new ExecutionWorker().start();
  if ((process.env.DATABASE_URL || localRuntimeEnabled) && process.env.FLOWFORGE_TRIGGER_SCHEDULER !== "false") triggers.startScheduler();
  app.use(credentialReferenceApiErrorHandler);
  app.use(aiProviderApiErrorHandler);
  app.use(operationsApiErrorHandler);
  app.use(identityApiErrorHandler);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);
