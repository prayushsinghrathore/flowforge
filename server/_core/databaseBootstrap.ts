import { databaseUrlFromEnvironment } from "./databaseConfig";

if (!process.env.DATABASE_URL) {
  const databaseUrl = databaseUrlFromEnvironment();
  if (databaseUrl) process.env.DATABASE_URL = databaseUrl;
}
