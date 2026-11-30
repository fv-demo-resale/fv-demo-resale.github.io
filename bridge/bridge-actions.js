// The reads Second Seat shares with other agent sites, through its action bridge. The
// bridge frame has no page, so these read a fresh board: the listings every visitor sees,
// never a listing one visitor made in their own tab.
import { Market } from "../js/market-data.js";

/**
 * Shares the public board with every site: the same listings the page shows to anyone,
 * with sellers by number only.
 */
class BridgeActions {
  /** Every site: the board is public. */
  static EVERY_SITE = ["*"];

  /**
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.readStateAction());
    actions.register(BridgeActions.listingAction());
  }

  /**
   * :return: The shared read of the board.
   */
  static readStateAction() {
    return {
      name: "get_market_state",
      description: "Read Second Seat's public listings (id, organizer, event, date, seat tier, quantity, price per ticket, whether the price was checked with the organizer, link), the organizers whose published terms Second Seat checks, and its publish rule. Changes nothing. Call it before answering about listings.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: BridgeActions.readState,
    };
  }

  /**
   * :return: The board as any visitor sees it.
   */
  static async readState() {
    const market = new Market();
    await market.refreshStatuses();
    return {
      marketplace: "Second Seat",
      note: "Made-up resale board for a demo. Nothing is sold and no payment is taken.",
      publish_rule: "A listing for an organizer that publishes resale terms is published only when that organizer's own code finds the price within its cap. Other listings are marked unverified.",
      organizers_with_terms: Object.keys(Market.organizers()),
      listings: market.publicListings(),
      statuses: "Each listing's status comes from its organizer's price check, made just now.",
    };
  }

  /**
   * :return: The shared read of one listing.
   */
  static listingAction() {
    return {
      name: "get_listing",
      description: "Read one public Second Seat listing by its id, such as ss-101. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id"],
        properties: { id: { type: "string", maxLength: 20, description: "The listing id, such as ss-101." } },
      },
      execute: BridgeActions.listing,
    };
  }

  /**
   * :param args: {id}.
   * :return: The listing, or a refusal.
   */
  static async listing(args) {
    const market = new Market();
    // Ask the organizer about this one listing only.
    await market.refreshStatuses(args.id);
    return market.listing(args.id);
  }
}

export const registerActions = BridgeActions.registerActions;
