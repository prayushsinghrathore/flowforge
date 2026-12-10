import type { Express, RequestHandler } from "express";
import { randomUUID } from "crypto";
import { timingSafeEqual } from "node:crypto";

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS" | "HEAD" | "OTHER";

const requestCounts = new Map<string, number>();
let totalRequests = 0;
let failedRequests = 0;
let inFlightRequests = 0;
let totalDurationMs = 0;
const providerRequests = new Map<string, number>();
const providerFailures = new Map<string, number>();
let providerDurationMs = 0;
const providerIds = new Set(["openai", "anthropic", "gemini", "azure-openai", "bedrock", "ollama", "mock"]);

export function recordProviderMetric(providerId: string, status: "succeeded" | "failed", durationMs: number) {
  const provider = providerIds.has(providerId) ? providerId : "other";
  providerRequests.set(provider, (providerRequests.get(provider) ?? 0) + 1);
  if (status === "failed") providerFailures.set(provider, (providerFailures.get(provider) ?? 0) + 1);
  providerDurationMs += Math.max(0, Math.trunc(durationMs));
}

const methodOf = (method: string): Method => ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"].includes(method) ? method as Method : "OTHER";

export const requestMetrics: RequestHandler = (request, response, next) => {
  const suppliedRequestId = request.get("x-request-id") ?? "";
  const requestId = /^[A-Za-z0-9._:-]{1,128}$/.test(suppliedRequestId) ? suppliedRequestId : randomUUID();
  response.setHeader("x-request-id", requestId);
  const normalizedPath = request.path.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ":id").replace(/\b\d+\b/g, ":n").slice(0, 256);
  const key = `${methodOf(request.method)} ${normalizedPath}`;
  const metricKey = requestCounts.has(key) || requestCounts.size < 200 ? key : `${methodOf(request.method)} OTHER`;
  requestCounts.set(metricKey, (requestCounts.get(metricKey) ?? 0) + 1);
  totalRequests += 1;
  inFlightRequests += 1;
  const startedAt = Date.now();
  response.on("finish", () => { inFlightRequests = Math.max(0, inFlightRequests - 1); totalDurationMs += Date.now() - startedAt; if (response.statusCode >= 500) failedRequests += 1; });
  next();
};

export const metricsHandler: RequestHandler = (request, response) => {
  if (!metricsAuthorized(request, response)) return;
  response.status(200).json({ service: "flowforge", totalRequests, failedRequests, routes: Object.fromEntries(requestCounts), timestamp: new Date().toISOString() });
};

function metricsAuthorized(request: Parameters<RequestHandler>[0], response: Parameters<RequestHandler>[1]) {
  if (process.env.NODE_ENV !== "production") return true;
  const expected = process.env.FLOWFORGE_METRICS_TOKEN ?? "";
  const supplied = request.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const expectedBytes = Buffer.from(expected); const suppliedBytes = Buffer.from(supplied);
  if (expectedBytes.length >= 32 && suppliedBytes.length === expectedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes)) return true;
  response.status(404).json({ error: { code: "NOT_FOUND", message: "Not found" } }); return false;
}

export const prometheusMetricsHandler: RequestHandler = (request, response) => {
  if (!metricsAuthorized(request, response)) return;
  const lines = ["# HELP flowforge_http_requests_total Total HTTP requests since process start.", "# TYPE flowforge_http_requests_total counter", `flowforge_http_requests_total ${totalRequests}`, "# HELP flowforge_http_failures_total Total HTTP responses with 5xx status.", "# TYPE flowforge_http_failures_total counter", `flowforge_http_failures_total ${failedRequests}`, "# HELP flowforge_http_in_flight Current requests being processed.", "# TYPE flowforge_http_in_flight gauge", `flowforge_http_in_flight ${inFlightRequests}`, "# HELP flowforge_http_request_duration_ms_total Total HTTP request duration in milliseconds.", "# TYPE flowforge_http_request_duration_ms_total counter", `flowforge_http_request_duration_ms_total ${totalDurationMs}`, "# HELP flowforge_ai_provider_requests_total AI provider requests by bounded provider and outcome.", "# TYPE flowforge_ai_provider_requests_total counter", "# HELP flowforge_ai_provider_failures_total Failed AI provider requests by bounded provider.", "# TYPE flowforge_ai_provider_failures_total counter", ...Array.from(providerRequests.entries()).flatMap(([provider, count]) => [`flowforge_ai_provider_requests_total{provider=\"${provider}\"} ${count}`, ...(providerFailures.has(provider) ? [`flowforge_ai_provider_failures_total{provider=\"${provider}\"} ${providerFailures.get(provider)}`] : [])]), "# HELP flowforge_ai_provider_duration_ms_total Total AI provider duration in milliseconds.", "# TYPE flowforge_ai_provider_duration_ms_total counter", `flowforge_ai_provider_duration_ms_total ${providerDurationMs}`];
  response.type("text/plain; version=0.0.4; charset=utf-8").status(200).send(`${lines.join("\n")}\n`);
};

export function registerObservabilityRoutes(app: Express) {
  app.get("/metrics", metricsHandler);
  app.get("/api/v1/metrics", metricsHandler);
  app.get("/metrics/prometheus", prometheusMetricsHandler);
}
