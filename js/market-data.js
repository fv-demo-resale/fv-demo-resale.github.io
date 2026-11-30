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
  { id: "ss-101", organizer: "Fernquay Music Hall", event_title: "Fernquay Winter Orchestra", date: "2027-02-12", tier_name: "Stalls A", quantity: 2, price: 75, price_basis: "per_ticket", currency: "GBP", seller: "Seller #31", status: "not checked yet" },
  { id: "ss-102", organizer: "Fernquay Music Hall", event_title: "Fernquay Winter Orchestra", date: "2027-02-12", tier_name: "Stalls B", quantity: 1, price: 58, price_basis: "per_ticket", currency: "GBP", seller: "Seller #8", status: "not checked yet" },
  { id: "ss-103", organizer: "Fernquay Music Hall", event_title: "Quayside Jazz Weekend", date: "2027-03-06", tier_name: "Standing", quantity: 1, price: 46, price_basis: "per_ticket", currency: "GBP", seller: "Seller #54", status: "not checked yet" },
  { id: "ss-104", organizer: "Fernquay Music Hall", event_title: "Fernquay Winter Orchestra", date: "2027-02-13", tier_name: "Balcony Rear", quantity: 2, price: 29, price_basis: "per_ticket", currency: "GBP", seller: "Seller #12", status: "not checked yet" },
  { id: "ss-105", organizer: "Pier Nine Comedy", event_title: "Dockside Comedy Night", date: "2027-02-20", tier_name: "General", quantity: 2, price: 30, price_basis: "per_ticket", currency: "GBP", seller: "Seller #77", status: "not checked yet" },
  { id: "ss-106", organizer: "Lighthouse Readings", event_title: "Quay Poetry Evening", date: "2027-02-27", tier_name: "Seat", quantity: 1, price: 15, price_basis: "per_ticket", currency: "GBP", seller: "Seller #40", status: "not checked yet" },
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
    this.nextNumber = 107;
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
      let check;
      try {
        check = await BridgeCall.read(o.bridge, "check_resale_price", fields, name);
      } catch (error) {
        // Fail closed: an organizer we could not ask might own this event.
        return { name, unreachable: true };
      }
      const unknown = check.verdict === "cannot_verify" && ["event_not_found", "event_not_named"].includes(check.reason_code);
      if (!unknown) return { name, check };
    }
    return null;
  }

  /**
   * Look for a known organizer's event whose title shares a distinctive word with the
   * listing, so a misspelled title cannot pass as another organizer's event.
   *
   * :param title: The listing's event title.
   * :return: A promise of {name, titles} for the first organizer with a near match, or null.
   */
  static close(a, b) {
    // Same word, the same first four letters, or one or two letters off ("Comdy", "Comedy").
    if (a === b || (a.length >= 4 && b.length >= 4 && a.slice(0, 4) === b.slice(0, 4))) return true;
    if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 2) return false;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
    }
    return d[a.length][b.length] <= 2;
  }

  static async nearMatch(title) {
    const words = String(title || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    for (const [name, o] of Object.entries(Market.organizers())) {
      let state;
      try {
        state = await BridgeCall.read(o.bridge, "get_resale_terms", {}, name);
      } catch (error) {
        return { name, titles: ["(its site could not be reached)"] };
      }
      const titles = [...new Set((state.events || []).map((e) => e.title))]
        // Two or more shared words (by their first four letters): "Fernquay Winter Orch" is
        // near "Fernquay Winter Orchestra"; "Quay Poetry Evening" is not near "Quayside Jazz".
        .filter((t) => {
          const tw = t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
          return words.filter((x) => tw.some((w) => Market.close(w, x))).length >= 2;
        });
      if (titles.length) return { name, titles };
    }
    return null;
  }

  /**
   * Check a draft with its organizer's own code: the organizer the seller named, or the
   * one whose terms know the event.
   *
   * :param draft: The listing fields.
   * :return: A promise of {publishable, status, reason, check, organizer}.
   */
  async check(draft) {
    // Second Seat prices are per ticket unless the draft says otherwise.
    draft = { ...draft, price_basis: draft.price_basis || "per_ticket" };
    const exact = Market.knownName(draft.organizer);
    const organizer = exact ? Market.organizers()[exact] : null;
    if (!organizer) {
      const fields0 = { event_title: draft.event_title, tier_name: draft.tier_name, quantity: draft.quantity, price: draft.price, price_basis: draft.price_basis };
      if (draft.date) fields0.date = draft.date;
      if (draft.month_day) fields0.month_day = draft.month_day;
      const found = await Market.findOrganizer(fields0);
      if (found?.unreachable) {
        return { publishable: false, status: null, reason: `Not published yet: ${found.name}'s site could not be reached to check whether this is its event. Try again later.`, check: null, organizer: null };
      }
      if (found) {
        return Market.verdict({ ...draft, organizer: found.name }, found.check, `The seller named "${draft.organizer}", but this event is in ${found.name}'s published terms, so ${found.name}'s cap applies. `);
      }
      const near = await Market.nearMatch(draft.event_title);
      if (near) {
        return {
          publishable: false,
          status: null,
          reason: `Not published yet: "${draft.event_title}" looks like ${near.name}'s event (${near.titles.join(", ")}). Choose ${near.name} and write the event as it does, so its cap can be checked.`,
          check: null,
          organizer: near.name,
        };
      }
      return {
        publishable: true,
        status: "unverified",
        reason: `${draft.organizer} publishes no resale terms that Second Seat can read, so the price is not checked. The listing is marked unverified (organizer publishes no terms).`,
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
  async refreshStatuses(onlyId = null) {
    // All listings at once: each check opens its own hidden frame on its organizer's site.
    await Promise.all(this.listings.filter((x) => !onlyId || x.id === onlyId).map(async (l) => {
      try {
        const r = await this.check(l);
        l.status = r.status || (r.check?.verdict === "over_cap" ? "over cap" : r.check?.verdict === "resale_not_permitted" ? "resale not allowed" : "cannot verify");
        l.check_reason = r.reason;
      } catch (error) {
        l.status = "not checked: organizer unreachable";
      }
    }));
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
      currency: result.check?.currency || "GBP",
      seller: "You (this tab only)",
      status: result.status,
      flags: result.check?.flags || [],
    };
    this.listings.unshift(listing);
    this.version += 1;
    return { ok: true, listing: { ...listing, link: `${Places.all().resale}/#${listing.id}` }, note: result.reason };
  }
}
