import type { Express, RequestHandler } from "express";
import { randomUUID } from "crypto";

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS" | "HEAD" | "OTHER";

const requestCounts = new Map<string, number>();
let totalRequests = 0;
let failedRequests = 0;

const methodOf = (method: string): Method => ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"].includes(method) ? method as Method : "OTHER";

export const requestMetrics: RequestHandler = (request, response, next) => {
  const requestId = request.get("x-request-id") || randomUUID();
  response.setHeader("x-request-id", requestId);
  const key = `${methodOf(request.method)} ${request.path}`;
  requestCounts.set(key, (requestCounts.get(key) ?? 0) + 1);
  totalRequests += 1;
  response.on("finish", () => { if (response.statusCode >= 500) failedRequests += 1; });
  next();
};

export const metricsHandler: RequestHandler = (_request, response) => {
  response.status(200).json({ service: "flowforge", totalRequests, failedRequests, routes: Object.fromEntries(requestCounts), timestamp: new Date().toISOString() });
};

export function registerObservabilityRoutes(app: Express) {
  app.get("/metrics", metricsHandler);
  app.get("/api/v1/metrics", metricsHandler);
}
