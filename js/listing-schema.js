// The JSON Schema of a listing to check, shared by every site's check action, so the
// organizer, the marketplace and the checker take the same input.

/**
 * Builds the input schema of a price check action.
 */
export class ListingSchema {
  /**
   * :return: A JSON Schema object for Check.listing's listing argument.
   */
  static schema() {
    return {
      type: "object",
      additionalProperties: false,
      required: ["quantity", "price", "price_basis"],
      properties: {
        event_id: { type: "string", maxLength: 80, description: "The event id from the organizer's terms, if known." },
        event_title: { type: "string", maxLength: 120, description: "The event title as the listing writes it, when the id is not known." },
        date: { type: "string", format: "date", description: "The performance date as YYYY-MM-DD, if the listing gives one." },
        month_day: { type: "string", minLength: 5, maxLength: 5, description: "The performance day as MM-DD when the listing gives a day but no year, such as 02-12 for 12 Feb. Never add a year yourself." },
        tier_id: { type: "string", maxLength: 40, description: "The seat tier id from the organizer's terms, if known." },
        tier_name: { type: "string", maxLength: 60, description: "The seat tier as the listing writes it, when the id is not known." },
        quantity: { type: "integer", minimum: 1, maximum: 50, description: "How many tickets the listing sells." },
        price: { type: "number", minimum: 0.01, maximum: 100000, description: "The asked price, as the listing gives it." },
        currency: { type: "string", minLength: 3, maxLength: 3, description: "The currency code the listing uses, such as USD, if it says." },
        price_basis: { type: "string", enum: ["per_ticket", "total", "unknown"], description: "Whether the price is per ticket, for all tickets, or the listing does not say." },
      },
    };
  }
}
