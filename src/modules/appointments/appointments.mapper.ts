import type { IkedaBooking } from "../../infrastructure/ikeda/ikeda.types";
import type {
  AppointmentResponseDTO,
  PublicAppointmentResponseDTO,
} from "./appointments.schema";
import { extractAnamiMetadata } from "./pricing";

export function mapBookingToAppointment(
  booking: IkedaBooking,
  clientFullName: string
): AppointmentResponseDTO {
  const meta = extractAnamiMetadata(booking.metadata, booking.total_price);

  return {
    id: booking.id,
    bookingCode: booking.booking_code,
    eventId: booking.event_id,
    startsAt: booking.starts_at,
    endsAt: booking.ends_at,
    durationMinutes: booking.total_duration_minutes,
    status: booking.status,
    locationType: meta.location_type,
    totalPrice: booking.total_price,
    anamiShare: meta.anami_share,
    hotelShare: meta.hotel_share,
    notes: booking.notes,
    client: {
      id: booking.client_id,
      fullName: clientFullName,
    },
    items: booking.items.map((item) => ({
      serviceId: item.catalog_item_id,
      service: { name: item.name_snapshot },
      priceAtTime: item.unit_price_snapshot,
    })),
  };
}

export function toPublicAppointment(
  appointment: AppointmentResponseDTO
): PublicAppointmentResponseDTO {
  const { anamiShare: _anamiShare, hotelShare: _hotelShare, ...publicData } =
    appointment;
  return publicData;
}
