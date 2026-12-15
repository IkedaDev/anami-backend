import { ikedaClient, IkedaHttpClient } from "../../infrastructure/ikeda/ikeda.client";
import type { IkedaCatalogItem } from "../../infrastructure/ikeda/ikeda.types";
import type { ServiceResponseDTO } from "./services.schema";

export function mapServiceFromIkeda(item: IkedaCatalogItem): ServiceResponseDTO {
  return {
    id: item.id,
    name: item.name,
    description: item.description,
    basePrice: item.base_price,
    durationMin: item.duration_minutes ?? 50,
    isActive: item.is_active,
  };
}

export class ServicesService {
  constructor(private readonly client: IkedaHttpClient = ikedaClient) {}

  async findAll(requestId?: string): Promise<ServiceResponseDTO[]> {
    const res = await this.client.searchCatalogItems(
      {
        filter: {
          and: [
            { field: "is_active", operator: "eq", value: true },
            { field: "item_type", operator: "eq", value: "SERVICE" },
          ],
        },
        orderBy: [{ field: "name", direction: "asc" }],
        pagination: { page: 1, limit: 100 },
      },
      {
        auth: { type: "apiKey" },
        requestId,
      }
    );

    return res.data.map(mapServiceFromIkeda);
  }
}
