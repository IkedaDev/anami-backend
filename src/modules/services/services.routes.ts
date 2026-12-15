import { createRoute, z } from "@hono/zod-openapi";
import { ServicesController } from "./services.controller";
import { serviceResponseSchema } from "./services.schema";
import { ServicesService } from "./services.service";

const service = new ServicesService();
const controller = new ServicesController(service);

const listRoute = createRoute({
  method: "get",
  path: "/services",
  tags: ["Services"],
  summary: "List all active services",
  responses: {
    200: {
      description: "List of services",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: z.array(serviceResponseSchema),
          }),
        },
      },
    },
  },
});

export const serviceRoutes = {
  list: listRoute,
};

export const serviceHandlers = {
  list: controller.getAll,
};
