import { ikedaClient, IkedaHttpClient } from "../../infrastructure/ikeda/ikeda.client";
import type { IkedaClient, IkedaCriteria } from "../../infrastructure/ikeda/ikeda.types";
import type {
  ClientResponseDTO,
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
    createdAt: client.created_at,
  };
}

export class ClientsService {
  constructor(private readonly client: IkedaHttpClient = ikedaClient) {}

  async findAll(
    accessToken: string,
    query?: string,
    requestId?: string
  ): Promise<ClientResponseDTO[]> {
    const trimmed = query?.trim();
    const criteria: IkedaCriteria = {
      orderBy: [{ field: "full_name", direction: "asc" }],
      pagination: { page: 1, limit: 100 },
    };

    if (trimmed) {
      criteria.filter = {
        or: [
          { field: "full_name", operator: "contains", value: trimmed },
          { field: "tax_id", operator: "contains", value: trimmed },
          { field: "email", operator: "contains", value: trimmed },
        ],
      };
    }

    const res = await this.client.searchClients(criteria, {
      auth: { type: "bearer", token: accessToken },
      requestId,
    });

    return res.data.map(mapClientFromIkeda);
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
      },
      {
        auth: { type: "bearer", token: accessToken },
        requestId,
      }
    );
    return mapClientFromIkeda(res.data);
  }
}
