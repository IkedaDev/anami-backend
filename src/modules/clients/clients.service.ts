import { ikedaClient, IkedaHttpClient } from "../../infrastructure/ikeda/ikeda.client";
import type {
  IkedaClient,
  IkedaClientTag,
  IkedaCriteria,
  IkedaFilterNode,
} from "../../infrastructure/ikeda/ikeda.types";
import type {
  ClientResponseDTO,
  ClientTagDTO,
  CreateClientDTO,
  UpdateClientDTO,
} from "./clients.schema";

export function mapClientFromIkeda(client: IkedaClient): ClientResponseDTO {
  return {
    id: client.id,
    fullName: client.full_name,
    email: client.email,
    phone: client.phone,
    address: client.address,
    rut: client.tax_id,
    notes: client.notes,
    tags: Array.isArray(client.tags) ? client.tags : [],
    createdAt: client.created_at,
  };
}

export function mapClientTagFromIkeda(tag: IkedaClientTag): ClientTagDTO {
  return {
    id: tag.id,
    name: tag.name,
    tone: tag.tone,
    createdAt: tag.created_at,
    updatedAt: tag.updated_at,
  };
}

export class ClientsService {
  constructor(private readonly client: IkedaHttpClient = ikedaClient) {}

  async findAll(
    accessToken: string,
    query?: string,
    tag?: string,
    requestId?: string
  ): Promise<ClientResponseDTO[]> {
    const trimmed = query?.trim();
    const trimmedTag = tag?.trim();
    const criteria: IkedaCriteria = {
      orderBy: [{ field: "full_name", direction: "asc" }],
      pagination: { page: 1, limit: 100 },
    };

    const andConditions: IkedaFilterNode[] = [];

    if (trimmed) {
      andConditions.push({
        or: [
          { field: "full_name", operator: "contains", value: trimmed },
          { field: "tax_id", operator: "contains", value: trimmed },
          { field: "email", operator: "contains", value: trimmed },
        ],
      });
    }

    if (trimmedTag) {
      andConditions.push({
        field: "tags",
        operator: "contains",
        value: trimmedTag,
      });
    }

    if (andConditions.length === 1 && "or" in andConditions[0]) {
      criteria.filter = andConditions[0];
    } else if (andConditions.length > 0) {
      criteria.filter = { and: andConditions };
    }

    const res = await this.client.searchClients(criteria, {
      auth: { type: "bearer", token: accessToken },
      requestId,
    });

    return res.data.map(mapClientFromIkeda);
  }

  async listTags(
    accessToken: string,
    requestId?: string
  ): Promise<ClientTagDTO[]> {
    const res = await this.client.listClientTags({
      auth: { type: "bearer", token: accessToken },
      requestId,
    });
    return res.data.map(mapClientTagFromIkeda);
  }

  async findOne(
    id: string,
    accessToken: string,
    requestId?: string
  ): Promise<ClientResponseDTO> {
    const res = await this.client.getClient(id, {
      auth: { type: "bearer", token: accessToken },
      requestId,
    });
    return mapClientFromIkeda(res.data);
  }

  async create(
    data: CreateClientDTO,
    accessToken: string,
    requestId?: string
  ): Promise<ClientResponseDTO> {
    const res = await this.client.createClient(
      {
        full_name: data.fullName,
        email: data.email,
        phone: data.phone,
        address: data.address,
        tax_id: data.rut,
        notes: data.notes,
        tags: data.tags,
      },
      {
        auth: { type: "bearer", token: accessToken },
        requestId,
      }
    );
    return mapClientFromIkeda(res.data);
  }

  async update(
    id: string,
    data: UpdateClientDTO,
    accessToken: string,
    requestId?: string
  ): Promise<ClientResponseDTO> {
    const res = await this.client.updateClient(
      id,
      {
        full_name: data.fullName,
        email: data.email,
        phone: data.phone,
        address: data.address,
        tax_id: data.rut,
        notes: data.notes,
        tags: data.tags,
      },
      {
        auth: { type: "bearer", token: accessToken },
        requestId,
      }
    );
    return mapClientFromIkeda(res.data);
  }
}
