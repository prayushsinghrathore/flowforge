import { defineConfig } from "drizzle-kit";
import { databaseUrlFromEnvironment } from "./server/_core/databaseConfig";

const connectionString = databaseUrlFromEnvironment();
if (!connectionString) {
  throw new Error("DATABASE_URL is required to run drizzle commands");
}

export default defineConfig({
  schema: "./drizzle/schema.ts",
  out: "./drizzle",
  dialect: "mysql",
  dbCredentials: {
    url: connectionString,
  },
});
