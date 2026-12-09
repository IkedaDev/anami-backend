import { setWorkerEnv } from "./config/env";
import app from "./server";

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    setWorkerEnv(env);
    return app.fetch(request, env, ctx);
  },
};
