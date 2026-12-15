import { createRoute, z } from "@hono/zod-openapi";
import { ClientsController } from "./clients.controller";
import {
  clientIdParamSchema,
  clientResponseSchema,
  clientTagResponseSchema,
  createClientSchema,
  updateClientSchema,
} from "./clients.schema";
import { ClientsService } from "./clients.service";

const service = new ClientsService();
const controller = new ClientsController(service);

const listRoute = createRoute({
  method: "get",
  path: "/clients",
  tags: ["Clients"],
  summary: "Search or list clients",
  request: {
    query: z.object({
      q: z
        .string()
        .optional()
        .openapi({ description: "Search by name, rut or email" }),
      tag: z
        .string()
        .optional()
        .openapi({ description: "Filter clients by tag name" }),
    }),
  },
  responses: {
    200: {
      description: "List of clients",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: z.array(clientResponseSchema),
          }),
        },
      },
    },
  },
});

const getOneRoute = createRoute({
  method: "get",
  path: "/clients/{id}",
  tags: ["Clients"],
  summary: "Get client details",
  request: {
    params: clientIdParamSchema,
  },
  responses: {
    200: {
      description: "Client details",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: clientResponseSchema,
          }),
        },
      },
    },
    404: { description: "Not found" },
    422: { description: "Invalid UUID" },
  },
});

const createRouteDef = createRoute({
  method: "post",
  path: "/clients",
  tags: ["Clients"],
  summary: "Register new client",
  request: {
    body: {
      content: {
        "application/json": { schema: createClientSchema },
      },
    },
  },
  responses: {
    201: {
      description: "Client created",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: clientResponseSchema,
          }),
        },
      },
    },
  },
});

const updateRoute = createRoute({
  method: "patch",
  path: "/clients/{id}",
  tags: ["Clients"],
  summary: "Update client information",
  request: {
    params: clientIdParamSchema,
    body: {
      content: {
        "application/json": { schema: updateClientSchema },
      },
    },
  },
  responses: {
    200: {
      description: "Client updated",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: clientResponseSchema,
          }),
        },
      },
    },
    404: { description: "Client not found" },
    422: { description: "Invalid UUID" },
  },
});

const listTagsRoute = createRoute({
  method: "get",
  path: "/clients/tags",
  tags: ["Clients"],
  summary: "List tenant client tags catalog",
  description:
    "Returns all client tags configured for the authenticated tenant from crm-api.",
  responses: {
    200: {
      description: "List of client tags",
      content: {
        "application/json": {
          schema: z.object({
            success: z.boolean(),
            data: z.array(clientTagResponseSchema),
          }),
        },
      },
    },
    401: { description: "Unauthorized" },
  },
});

export const clientRoutes = {
  list: listRoute,
  listTags: listTagsRoute,
  getOne: getOneRoute,
  create: createRouteDef,
  update: updateRoute,
};

export const clientHandlers = {
  list: controller.getAll,
  listTags: controller.listTags,
  getOne: controller.getOne,
  create: controller.create,
  update: controller.update,
};
