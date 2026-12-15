import type { Context } from "hono";
import { ApiResponse } from "../../core/api-response";
import { requireAccessToken, type AppEnv } from "../../core/types";
import { assertValidUuid } from "../../core/validators";
import type { CreateClientDTO, UpdateClientDTO } from "./clients.schema";
import { ClientsService } from "./clients.service";

export class ClientsController {
  constructor(private readonly service: ClientsService) {}

  getAll = async (c: Context<AppEnv>) => {
    const accessToken = requireAccessToken(c);
    const query = c.req.query("q");
    const tag = c.req.query("tag");
    const clients = await this.service.findAll(
      accessToken,
      query,
      tag,
      c.get("requestId")
    );
    return ApiResponse.success(c, clients, "Success", 200);
  };

  listTags = async (c: Context<AppEnv>) => {
    const accessToken = requireAccessToken(c);
    const tags = await this.service.listTags(accessToken, c.get("requestId"));
    return ApiResponse.success(c, tags, "Success", 200);
  };

  getOne = async (c: Context<AppEnv>) => {
    const accessToken = requireAccessToken(c);
    const id = assertValidUuid(c.req.param("id"), "id");
    const client = await this.service.findOne(
      id,
      accessToken,
      c.get("requestId")
    );
    return ApiResponse.success(c, client, "Success", 200);
  };

  create = async (c: Context<AppEnv>) => {
    const accessToken = requireAccessToken(c);
    const body = c.req.valid("json" as never) as CreateClientDTO;
    const newClient = await this.service.create(
      body,
      accessToken,
      c.get("requestId")
    );
    return ApiResponse.success(
      c,
      newClient,
      "Client registered successfully",
      201
    );
  };

  update = async (c: Context<AppEnv>) => {
    const accessToken = requireAccessToken(c);
    const id = assertValidUuid(c.req.param("id"), "id");
    const body = c.req.valid("json" as never) as UpdateClientDTO;
    const updatedClient = await this.service.update(
      id,
      body,
      accessToken,
      c.get("requestId")
    );
    return ApiResponse.success(
      c,
      updatedClient,
      "Client updated successfully",
      200
    );
  };
}
