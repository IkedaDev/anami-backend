import { serve } from "@hono/node-server";
import "dotenv/config";
import { getEnv } from "./config/env";
import app from "./server";

const env = getEnv();

console.log(`🚀 Anami BFF Stateless running on port ${env.PORT}`);
console.log(`📄 Docs available at http://localhost:${env.PORT}/reference`);

serve({
  fetch: app.fetch,
  port: env.PORT,
});
