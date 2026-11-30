// Second Seat's listings and its publish rule. No page access, so the page, the site
// actions and the action bridge frame use this one module. Listings live in memory: a
// demo with no server, so a new listing stays in the tab that made it.
import { BridgeCall } from "./bridge-call.js";
import { Places } from "./places.js";

/**
 * The listings already on the board when a page opens. All made up. Sellers are shown by
 * number only: the board never shows a name or contact.
 */
export const SEED_LISTINGS = Object.freeze([
  { id: "ss-101", organizer: "Fernquay Music Hall", event_title: "Fernquay Winter Orchestra", date: "2027-02-12", tier_name: "Stalls A", quantity: 2, price: 75, price_basis: "per_ticket", seller: "Seller #31", status: "not checked yet" },
  { id: "ss-102", organizer: "Fernquay Music Hall", event_title: "Fernquay Winter Orchestra", date: "2027-02-12", tier_name: "Stalls B", quantity: 1, price: 58, price_basis: "per_ticket", seller: "Seller #8", status: "not checked yet" },
  { id: "ss-103", organizer: "Fernquay Music Hall", event_title: "Quayside Jazz Weekend", date: "2027-03-06", tier_name: "Standing", quantity: 1, price: 46, price_basis: "per_ticket", seller: "Seller #54", status: "not checked yet" },
  { id: "ss-104", organizer: "Fernquay Music Hall", event_title: "Fernquay Winter Orchestra", date: "2027-02-13", tier_name: "Balcony Rear", quantity: 2, price: 29, price_basis: "per_ticket", seller: "Seller #12", status: "not checked yet" },
  { id: "ss-105", organizer: "Pier Nine Comedy", event_title: "Dockside Comedy Night", date: "2027-02-20", tier_name: "General", quantity: 2, price: 35, price_basis: "per_ticket", seller: "Seller #77", status: "not checked yet" },
]);

/**
 * The board and the rule for adding to it.
 */
export class Market {
  /**
   * :param listings: The listings to start with.
   */
  constructor(listings = SEED_LISTINGS) {
    this.listings = listings.map((l) => ({ ...l }));
    this.nextNumber = 106;
    this.version = 0;
  }

  /**
   * :return: The organizers whose published terms this board checks, by name.
   */
  static organizers() {
    return Places.organizers();
  }

  /**
   * :return: Every listing on the board, as plain data.
   */
  publicListings() {
    return this.listings.map((l) => ({ ...l, link: `${Places.all().resale}/#${l.id}` }));
  }

  /**
   * :param id: A listing id.
   * :return: The listing, or a refusal.
   */
  listing(id) {
    const found = this.publicListings().find((l) => l.id === id);
    return found ? { ok: true, listing: found } : { ok: false, reason: `No listing with id ${id} on Second Seat.` };
  }

  /**
   * Ask the organizer's own code whether a draft listing's price is within its terms.
   *
   * :param draft: organizer, event_title, date, tier_name, quantity, price, price_basis.
   * :return: A promise of {publishable, status, reason, check}.
   */
  /**
   * :param label: An organizer name as a seller or an agent writes it.
   * :return: The known organizer's exact name, matched without case or spacing, or null.
   */
  static knownName(label) {
    const want = String(label || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    return Object.keys(Market.organizers()).find((name) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() === want) || null;
  }

  /**
   * Find which known organizer runs the listing's event, whatever organizer the seller
   * named, so naming another organizer cannot skip the check.
   *
   * :param fields: The listing fields sent to an organizer.
   * :return: A promise of {name, check} for the first organizer whose terms know the event, or null.
   */
  static async findOrganizer(fields) {
    for (const [name, o] of Object.entries(Market.organizers())) {
      const check = await BridgeCall.read(o.bridge, "check_resale_price", fields, name);
      const unknown = check.verdict === "cannot_verify" && /not in the organizer's terms|does not name the event/.test(check.reasons.join(" "));
      if (!unknown) return { name, check };
    }
    return null;
  }

  async check(draft) {
    const exact = Market.knownName(draft.organizer);
    const organizer = exact ? Market.organizers()[exact] : null;
    if (!organizer) {
      const fields0 = { event_title: draft.event_title, tier_name: draft.tier_name, quantity: draft.quantity, price: draft.price, price_basis: draft.price_basis };
      if (draft.date) fields0.date = draft.date;
      if (draft.month_day) fields0.month_day = draft.month_day;
      const found = await Market.findOrganizer(fields0);
      if (found) {
        return Market.verdict({ ...draft, organizer: found.name }, found.check, `The seller named "${draft.organizer}", but this event is in ${found.name}'s published terms, so ${found.name}'s cap applies. `);
      }
      return {
        publishable: true,
        status: "unverified",
        reason: `${draft.organizer} publishes no resale terms that Second Seat can read, so the price is not checked. The listing is marked unverified.`,
        check: null,
      };
    }
    const fields = {
      event_title: draft.event_title,
      tier_name: draft.tier_name,
      quantity: draft.quantity,
      price: draft.price,
      price_basis: draft.price_basis,
    };
    if (draft.date) fields.date = draft.date;
    if (draft.month_day) fields.month_day = draft.month_day;
    const check = await BridgeCall.read(organizer.bridge, "check_resale_price", fields, exact);
    return Market.verdict({ ...draft, organizer: exact }, check, "");
  }

  /**
   * :param draft: The draft, with the organizer's exact name.
   * :param check: The organizer's check result.
   * :param prefix: A sentence to put first, or "".
   * :return: {publishable, status, reason, check, organizer}.
   */
  static verdict(draft, check, prefix) {
    const say = {
      within_cap: [true, "verified", `Within ${draft.organizer}'s published cap.${check.flags?.length ? " Note: " + check.flags.join("; ") + "." : ""}`],
      over_cap: [false, null, `Refused: ${check.reasons.join("; ")}. ${draft.organizer}'s cap is ${check.cap_per_ticket} ${check.currency} per ticket (${check.cap_rule}).`],
      resale_not_permitted: [false, null, `Refused: ${draft.organizer} does not allow resale for this event. ${check.reasons.join("; ")}`],
      cannot_verify: [false, null, `Not published yet: ${check.reasons.join("; ")}${check.candidates?.length ? `. Choose one of: ${check.candidates.join(", ")}` : ""}.`],
    }[check.verdict];
    return { publishable: say[0], status: say[1], reason: prefix + say[2], check, organizer: draft.organizer };
  }

  /**
   * Ask each listing's organizer about its price, so every badge on the board comes
   * from a check made now, not from a stored label.
   *
   * :return: A promise of the listings with fresh statuses.
   */
  async refreshStatuses() {
    for (const l of this.listings) {
      try {
        const r = await this.check(l);
        l.status = r.status || (r.check?.verdict === "over_cap" ? "over cap" : r.check?.verdict === "resale_not_permitted" ? "resale not allowed" : "cannot verify");
        l.check_reason = r.reason;
      } catch (error) {
        l.status = "not checked: organizer unreachable";
      }
    }
    return this.publicListings();
  }

  /**
   * Publish a listing, after the organizer's check passes. The check runs again here, so
   * a draft checked earlier cannot slip through after the organizer's terms change.
   *
   * :param draft: The listing fields.
   * :return: A promise of {ok, listing} or {ok: false, reason}.
   */
  async publish(draft) {
    const result = await this.check(draft);
    if (!result.publishable) return { ok: false, reason: result.reason, check: result.check };
    const listing = {
      id: `ss-${this.nextNumber++}`,
      organizer: result.organizer || draft.organizer,
      event_title: result.check?.event?.title || draft.event_title,
      date: result.check?.event?.date || draft.date || "",
      tier_name: result.check?.tier?.name || draft.tier_name,
      quantity: draft.quantity,
      price: draft.price,
      price_basis: draft.price_basis,
      seller: "You (this tab only)",
      status: result.status,
      flags: result.check?.flags || [],
    };
    this.listings.unshift(listing);
    this.version += 1;
    return { ok: true, listing: { ...listing, link: `${Places.all().resale}/#${listing.id}` }, note: result.reason };
  }
}
