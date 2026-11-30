// Registers Second Seat's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
import { App } from "./script.js";
import { Market } from "./js/market-data.js";

/**
 * Describes the board's operations as actions the agents can call.
 */
class SiteActions {
  /**
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.checkAction());
    actions.register(SiteActions.publishAction());
    actions.register(SiteActions.listingAction());
  }

  /**
   * :return: The schema of a draft listing, shared by check and publish.
   */
  static draftSchema() {
    return {
      type: "object",
      additionalProperties: false,
      required: ["organizer", "event_title", "tier_name", "quantity", "price"],
      properties: {
        organizer: { type: "string", maxLength: 80, description: `The event's organizer, as the visitor names it. Organizers whose terms Second Seat checks: ${Object.keys(Market.organizers()).join(", ")}.` },
        event_title: { type: "string", maxLength: 120, description: "The event title." },
        date: { type: "string", format: "date", description: "The performance date as YYYY-MM-DD. Ask for it when the event has more than one performance." },
        month_day: { type: "string", minLength: 5, maxLength: 5, description: "The performance day as MM-DD when the visitor gives a day but no year, such as 02-12. Never add a year yourself." },
        tier_name: { type: "string", maxLength: 60, description: "The seat tier, as the organizer names it." },
        quantity: { type: "integer", minimum: 1, maximum: 20, description: "How many tickets." },
        price: { type: "number", minimum: 0.01, maximum: 100000, description: "The asking price per ticket, in pounds (GBP)." },
        price_basis: { type: "string", enum: ["per_ticket"], description: "Second Seat prices are always per ticket." },
      },
    };
  }

  /**
   * :return: The read action for the board.
   */
  static readStateAction() {
    return {
      name: "get_market_state",
      description: "Read Second Seat's listings (id, organizer, event, date, seat tier, quantity, price per ticket, whether the price was checked with the organizer, link), the organizers whose published terms Second Seat checks, the publish rule, its version, the last check on this page and the page's facts. Call it before answering about listings.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: SiteActions.readState,
    };
  }

  /**
   * :return: A copy of the page state.
   */
  static readState() {
    return App.page.getState();
  }

  /**
   * :return: The read action that asks the organizer's code about a draft's price.
   */
  static checkAction() {
    return {
      name: "check_listing_price",
      description: "Before publishing, ask the event organizer's own site whether a draft listing's price is within the organizer's published resale cap. Second Seat's code sends only the event, date, seat tier, quantity and price to the organizer's site and returns its verdict: publishable, the reason, and the organizer's numbers (face value, fees, cap per ticket, ratio). Report them as they are. Changes nothing.",
      effect: "read",
      inputSchema: SiteActions.draftSchema(),
      execute: SiteActions.check,
    };
  }

  /**
   * :param args: The validated draft.
   * :return: A promise of the check.
   */
  static check(args) {
    return App.page.checkDraft(args);
  }

  /**
   * :return: The irreversible publish action.
   */
  static publishAction() {
    return {
      name: "publish_listing",
      description: "Call it only when the visitor asks to publish, after website_check_listing_price said publishable in this turn. Publishes the listing on the board. The organizer's check runs again first, and the site refuses a price over the cap with the organizer's reason. The browser asks the visitor to confirm. Returns the listing id and link. Nothing is sold and no payment is taken.",
      effect: "irreversible",
      inputSchema: SiteActions.draftSchema(),
      execute: SiteActions.publish,
    };
  }

  /**
   * :param args: The validated, visitor-confirmed draft.
   * :return: A promise of the listing or a refusal.
   */
  static publish(args) {
    return App.page.publish(args);
  }

  /**
   * :return: The read of one listing, the same as the bridge shares, also on the page.
   */
  static listingAction() {
    return {
      name: "get_listing",
      description: "Read one listing on this board by its id, such as ss-101, with its current status. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id"],
        properties: { id: { type: "string", maxLength: 20, description: "The listing id, such as ss-101." } },
      },
      execute: (args) => App.page.market.listing(args.id),
    };
  }
}

export const registerActions = SiteActions.registerActions;
