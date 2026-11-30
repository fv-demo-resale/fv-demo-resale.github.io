// Face Value core: checks a resale listing against the resale terms an event's
// organizer publishes. Pure functions, no network and no page access, so the same file
// runs in the organizer's site, the resale marketplace, the checker and Node tests.
//
// Money is handled in integer cents. The organizer's terms are the only source of face
// values and caps: this module never guesses a price and never judges the law.

/** The terms format this module reads. */
export const TERMS_FORMAT = "face-value-terms/0.1";

/** Verdicts, from the most to the least certain. */
// Every result also carries reason_code, a stable machine-readable reason (such as
// event_not_found, date_needed, tier_ambiguous, over_cap) that callers match on,
// so another organizer's own implementation only has to return the same codes.
export const VERDICT = Object.freeze({
  WITHIN: "within_cap",
  OVER: "over_cap",
  NOT_PERMITTED: "resale_not_permitted",
  CANNOT_VERIFY: "cannot_verify",
});

/** What a price check can never show, returned with every verdict. */
export const CANNOT_PROVE = Object.freeze([
  "that the seats are in the tier and on the date the seller states",
  "that the seller holds these tickets or can transfer them",
  "that the listing is still live or the price is final",
  "whether the seller resells as a business, which some laws treat differently",
  "anything about the law where you live: these are the organizer's published terms, not legal advice",
]);

/**
 * Validates and normalises a terms document.
 */
export class Terms {
  /**
   * Check a parsed terms document and return a list of problems.
   *
   * :param doc: The parsed JSON document.
   * :return: A list of problem strings; empty when the document is usable.
   */
  static problems(doc) {
    const out = [];
    if (!doc || typeof doc !== "object") return ["terms are not a JSON object"];
    if (doc.format !== TERMS_FORMAT) out.push(`format must be "${TERMS_FORMAT}"`);
    if (!doc.publisher || typeof doc.publisher.name !== "string" || !doc.publisher.name.trim()) out.push("publisher.name is missing");
    if (typeof doc.currency !== "string" || !/^[A-Z]{3}$/.test(doc.currency)) out.push("currency must be a 3-letter code");
    if (doc.updated !== undefined && !Terms.realDate(doc.updated)) out.push("updated must be a real date as YYYY-MM-DD");
    if (!Array.isArray(doc.events) || doc.events.length === 0) out.push("events must be a non-empty list");
    const ids = new Set();
    for (const [i, ev] of (doc.events || []).entries()) {
      const at = `events[${i}]`;
      if (typeof ev.id !== "string" || !ev.id) out.push(`${at}.id is missing`);
      else if (ids.has(ev.id)) out.push(`${at}.id "${ev.id}" is used twice`);
      ids.add(ev.id);
      if (typeof ev.title !== "string" || !ev.title) out.push(`${at}.title is missing`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ev.date || "") || !Terms.realDate(ev.date)) out.push(`${at}.date must be a real date as YYYY-MM-DD`);
      if (!Number.isInteger(ev.per_buyer_limit) || ev.per_buyer_limit < 1) out.push(`${at}.per_buyer_limit must be a positive integer`);
      const r = ev.resale;
      if (!r || typeof r.allowed !== "boolean") out.push(`${at}.resale.allowed must be true or false`);
      else if (r.allowed) {
        if (typeof r.cap_percent !== "number" || r.cap_percent < 0 || r.cap_percent > 1000 || !Money.isAmount(r.cap_percent)) out.push(`${at}.resale.cap_percent must be a number from 0 to 1000 with at most 2 decimals`);
        if (typeof r.cap_includes_fees !== "boolean") out.push(`${at}.resale.cap_includes_fees must be true or false`);
      }
      if (!Array.isArray(ev.tiers) || ev.tiers.length === 0) out.push(`${at}.tiers must be a non-empty list`);
      const tierIds = new Set();
      for (const [j, t] of (ev.tiers || []).entries()) {
        const tt = `${at}.tiers[${j}]`;
        if (typeof t.id !== "string" || !t.id) out.push(`${tt}.id is missing`);
        else if (tierIds.has(t.id)) out.push(`${tt}.id "${t.id}" is used twice`);
        tierIds.add(t.id);
        if (typeof t.name !== "string" || !t.name) out.push(`${tt}.name is missing`);
        if (!Money.isAmount(t.face_value) || t.face_value <= 0) out.push(`${tt}.face_value must be an amount above 0 with at most 2 decimals`);
        if (t.fees !== undefined && (typeof t.fees !== "object" || t.fees === null || Array.isArray(t.fees))) out.push(`${tt}.fees must be an object of named amounts`);
        if (t.aliases !== undefined && (!Array.isArray(t.aliases) || t.aliases.some((a) => typeof a !== "string" || !a.trim()))) out.push(`${tt}.aliases must be a list of names`);
        for (const [k, v] of Object.entries(t.fees && typeof t.fees === "object" ? t.fees : {})) {
          if (!Money.isAmount(v)) out.push(`${tt}.fees.${k} must be an amount with at most 2 decimals`);
        }
      }
    }
    return out;
  }
}

Terms.realDate = (text) => {
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
};

/**
 * Plain tables of a terms document, for pages and read actions.
 */
export class PriceTable {
  /**
   * :param event: An event from a valid terms document.
   * :param tier: One of its tiers.
   * :return: {face_value, fees, paid, cap_per_ticket} in currency units, or cap null
   *   when resale is not allowed.
   */
  static tierPrices(event, tier) {
    const feesCents = Object.values(tier.fees || {}).reduce((s, v) => s + Money.cents(v), 0);
    const faceCents = Money.cents(tier.face_value);
    const paidCents = faceCents + feesCents;
    let cap = null;
    if (event.resale.allowed) {
      const base = event.resale.cap_includes_fees ? paidCents : faceCents;
      // Basis points keep the arithmetic in integers: 12.5% is 1250.
      const bp = Math.round(event.resale.cap_percent * 100);
      cap = Money.units(Math.floor(base * (10000 + bp) / 10000));
    }
    return { face_value: Money.units(faceCents), fees: Money.units(feesCents), paid: Money.units(paidCents), cap_per_ticket: cap };
  }

  /**
   * :param terms: A valid terms document.
   * :return: One entry per event with its resale rule and its tiers' prices and caps.
   */
  static events(terms) {
    return terms.events.map((event) => ({
      id: event.id,
      title: event.title,
      date: event.date,
      time: event.time || null,
      per_buyer_limit: event.per_buyer_limit,
      resale: event.resale.allowed
        ? `allowed up to ${event.resale.cap_percent}% over ${event.resale.cap_includes_fees ? "face value plus fees" : "face value"}`
        : "not allowed",
      resale_note: event.resale.note || "",
      tiers: event.tiers.map((tier) => ({ id: tier.id, name: tier.name, ...PriceTable.tierPrices(event, tier) })),
    }));
  }
}

/**
 * Integer-cent money helpers.
 */
export class Money {
  /**
   * :param value: A candidate amount.
   * :return: True for a non-negative number with at most two decimals.
   */
  static isAmount(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0
      && Math.abs(Math.round(value * 100) - value * 100) < 1e-6;
  }

  /**
   * :param value: An amount in currency units.
   * :return: The amount in integer cents.
   */
  static cents(value) {
    return Math.round(value * 100);
  }

  /**
   * :param cents: An amount in integer cents.
   * :return: The amount in currency units, as a number with two decimals.
   */
  static units(cents) {
    return Math.round(cents) / 100;
  }
}

/**
 * Finds the event and the tier a listing names.
 */
export class Matcher {
  /**
   * :param text: Free text.
   * :return: Lower-case words without punctuation, joined by single spaces.
   */
  static norm(text) {
    return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  /**
   * Find the event: by id, or by title words and date.
   *
   * :param terms: A valid terms document.
   * :param listing: The listing fields.
   * :return: {event} or {problem, candidates}.
   */
  static event(terms, listing) {
    if (listing.event_id) {
      const ev = terms.events.find((e) => e.id === listing.event_id);
      return ev ? { event: ev } : { code: "event_not_found", problem: `no event with id "${listing.event_id}" in the organizer's terms`, candidates: [] };
    }
    // Word sets, not substrings: "Winter Orchestra" may shorten "Fernquay Winter
    // Orchestra", but "Fernquay Winter Orchestra Tribute Night" is another event.
    // Posts often put the organizer's name in front, such as "Pier Nine Comedy - Dockside
    // Comedy Night": those words belong to the organizer, not the event.
    const own = Matcher.norm(terms.publisher.name);
    let text = Matcher.norm(listing.event_title);
    if (own && text.startsWith(own + " ")) text = text.slice(own.length + 1);
    if (own && text.endsWith(" " + own)) text = text.slice(0, -own.length - 1);
    const ownShort = own.split(" ").slice(0, 2).join(" ");
    for (const name of [own, ownShort]) {
      if (name && text.endsWith(" at " + name)) text = text.slice(0, -(name.length + 4));
    }
    const words = new Set(text.split(" ").filter(Boolean));
    if (words.size === 0) return { code: "event_not_named", problem: "the listing does not name the event", candidates: [] };
    const scored = terms.events.map((e) => {
      const title = new Set(Matcher.norm(e.title).split(" "));
      const missing = [...words].filter((w) => !title.has(w));
      return { e, title, missing };
    });
    // Every listing word is in the title, and the listing names at least two words
    // or the whole title.
    let found = scored.filter((x) => x.missing.length === 0 && (words.size >= 2 || words.size === x.title.size)).map((x) => x.e);
    if (found.length === 0) {
      const extra = scored.filter((x) => [...x.title].every((w) => words.has(w)));
      if (extra.length) {
        return {
          code: "event_extra_words", problem: `the listing's title has words the organizer's title does not ("${extra[0].missing.join(" ")}"), so it may be another event`,
          candidates: [...new Set(extra.map((x) => x.e.title))],
        };
      }
      return { code: "event_not_found", problem: "the listing's event is not in the organizer's terms", candidates: [] };
    }
    if (listing.date) found = found.filter((e) => e.date === listing.date);
    // A day with no year, as posts often write it, such as "Fri 12 Feb" -> "02-12".
    if (listing.month_day) {
      if (!/^\d{2}-\d{2}$/.test(listing.month_day) || !Terms.realDate(`2028-${listing.month_day}`)) {
        return { code: "day_invalid", problem: `"${listing.month_day}" is not a day as MM-DD`, candidates: [] };
      }
      found = found.filter((e) => e.date.slice(5) === listing.month_day);
    }
    if (found.length === 1) return { event: found[0] };
    if (found.length === 0) {
      return { code: "date_not_found", problem: `the organizer lists no performance of this event on ${listing.date || listing.month_day}`, candidates: [] };
    }
    return {
      code: "date_needed", problem: "the event has more than one performance: the listing must give the date",
      candidates: found.map((e) => `${e.id} (${e.date})`),
    };
  }

  /**
   * Find the tier: by id, by exact name, or by a unique partial name.
   *
   * :param event: The matched event.
   * :param listing: The listing fields.
   * :return: {tier} or {problem, candidates}.
   */
  static tier(event, listing) {
    if (listing.tier_id) {
      const t = event.tiers.find((x) => x.id === listing.tier_id);
      return t ? { tier: t } : { code: "tier_not_found", problem: `no seat tier with id "${listing.tier_id}" for this event`, candidates: event.tiers.map((x) => x.name) };
    }
    const want = Matcher.norm(listing.tier_name);
    if (!want) return { code: "tier_needed", problem: "the listing does not say which seat tier", candidates: event.tiers.map((x) => x.name) };
    const exact = event.tiers.filter((x) => Matcher.norm(x.name) === want || (x.aliases || []).some((a) => Matcher.norm(a) === want));
    if (exact.length === 1) return { tier: exact[0] };
    // Whole words only, aliases included: "Balcony" fits "Balcony Front" and "Balcony Rear".
    const wantWords = want.split(" ");
    // A lone letter or number, such as "A", could be a block or a row: no partial match.
    if (!wantWords.some((w) => w.length >= 3)) {
      return { code: "tier_too_short", problem: `"${listing.tier_name}" is too short to tell which seat tier it is`, candidates: event.tiers.map((x) => x.name) };
    }
    const partial = event.tiers.filter((x) => [x.name, ...(x.aliases || [])].some((n) => {
      const nameWords = Matcher.norm(n).split(" ");
      // Only a shortening of the tier's name: "VIP Standing" or "GA Pit" may be another product.
      return wantWords.every((w) => nameWords.includes(w));
    }));
    if (partial.length === 1) return { tier: partial[0] };
    if (partial.length === 0) {
      return { code: "tier_not_found", problem: `no seat tier called "${listing.tier_name}" for this event`, candidates: event.tiers.map((x) => x.name) };
    }
    return {
      code: "tier_ambiguous", problem: `"${listing.tier_name}" could be more than one seat tier`,
      candidates: partial.map((x) => x.name),
    };
  }
}

/**
 * Computes the verdict for one listing.
 */
export class Check {
  /**
   * Check a listing against the organizer's terms.
   *
   * :param terms: A terms document (it is validated first).
   * :param listing: {event_id | event_title, date?, tier_id | tier_name, quantity,
   *   price, price_basis: "per_ticket" | "total" | "unknown"}
   * :return: A plain-data result with verdict, reasons, numbers and cannot_prove.
   */
  static listing(terms, listing) {
    const base = { verdict: VERDICT.CANNOT_VERIFY, reasons: [], flags: [], cannot_prove: [...CANNOT_PROVE] };
    const termProblems = Terms.problems(terms);
    if (termProblems.length) {
      return { ...base, reason_code: "terms_invalid", reasons: ["the organizer's terms are not valid: " + termProblems.slice(0, 3).join("; ")] };
    }
    base.organizer = terms.publisher.name;
    base.currency = terms.currency;
    if (listing.currency && listing.currency.toUpperCase() !== terms.currency) {
      return { ...base, reason_code: "currency_mismatch", reasons: [`the listing is priced in ${listing.currency.toUpperCase()}, but the organizer's terms are in ${terms.currency}`] };
    }
    const quantity = listing.quantity;
    if (!Number.isInteger(quantity) || quantity < 1) {
      return { ...base, reason_code: "quantity_needed", reasons: ["the listing does not say how many tickets"] };
    }
    if (!Money.isAmount(listing.price) || listing.price === 0) {
      return { ...base, reason_code: "price_needed", reasons: ["the listing has no usable price"] };
    }
    const ev = Matcher.event(terms, listing);
    if (!ev.event) return { ...base, reason_code: ev.code, reasons: [ev.problem], candidates: ev.candidates };
    const event = ev.event;
    base.event = { id: event.id, title: event.title, date: event.date };
    if (listing.month_day && !listing.date && !listing.event_id) {
      base.flags.push(`the listing gave no year; ${event.date} is the only performance on that day in the organizer's terms`);
    }
    if (quantity > event.per_buyer_limit) {
      base.flags.push(`${quantity} tickets is more than the ${event.per_buyer_limit} one buyer could buy for this event`);
    }
    if (!event.resale.allowed) {
      return { ...base, verdict: VERDICT.NOT_PERMITTED, reason_code: "resale_not_permitted", reasons: [event.resale.note || "the organizer does not allow resale for this event"] };
    }
    const tr = Matcher.tier(event, listing);
    if (!tr.tier) return { ...base, reason_code: tr.code, reasons: [tr.problem], candidates: tr.candidates };
    const tier = tr.tier;
    // One source for the cap: the same numbers the organizer's page shows.
    const prices = PriceTable.tierPrices(event, tier);
    const faceCents = Money.cents(prices.face_value);
    const feesCents = Money.cents(prices.fees);
    const capCents = Money.cents(prices.cap_per_ticket);
    const priceCents = Money.cents(listing.price);
    const readings = Check.readings(listing.price_basis, priceCents, quantity);
    const paidCents = faceCents + feesCents;
    const numbers = readings.map((r) => ({
      basis: r.basis,
      per_ticket: Money.units(r.perTicket),
      ratio_to_face_value: Math.round((r.perTicket / faceCents) * 100) / 100,
      ratio_to_price_paid: Math.round((r.perTicket / paidCents) * 100) / 100,
      over_cap_per_ticket: Money.units(Math.max(0, r.perTicket - capCents)),
      over_cap_total: Money.units(Math.max(0, r.totalCents - capCents * quantity)),
      // Totals for all tickets, so no model has to multiply.
      asked_total: Money.units(r.totalCents),
      paid_total: Money.units(paidCents * quantity),
      cap_total: Money.units(capCents * quantity),
    }));
    // A total is compared as a total, so splitting it per ticket cannot round away a cent.
    const over = readings.map((r) => r.totalCents > capCents * quantity);
    const result = {
      ...base,
      tier: { id: tier.id, name: tier.name },
      quantity,
      face_value: Money.units(faceCents),
      fees: Money.units(feesCents),
      cap_per_ticket: Money.units(capCents),
      highest_cap_on_this_date: Money.units(Math.max(...event.tiers.map((t) => Money.cents(PriceTable.tierPrices(event, t).cap_per_ticket)))),
      cap_rule: `${event.resale.cap_percent}% over ${event.resale.cap_includes_fees ? "face value plus fees" : "face value"}`,
      readings: numbers,
    };
    if (over.every(Boolean)) {
      return { ...result, verdict: VERDICT.OVER, reason_code: "over_cap", reasons: [`asks more than the organizer's cap of ${Money.units(capCents)} ${terms.currency} per ticket`] };
    }
    if (over.every((x) => !x)) {
      return { ...result, verdict: VERDICT.WITHIN, reason_code: "within_cap", reasons: [`at or under the organizer's cap of ${Money.units(capCents)} ${terms.currency} per ticket`] };
    }
    return {
      ...result,
      verdict: VERDICT.CANNOT_VERIFY,
      reason_code: "price_basis_needed",
      reasons: ["the listing does not say whether the price is per ticket or for all tickets, and the verdict depends on it"],
    };
  }

  /**
   * :param basis: "per_ticket", "total" or "unknown".
   * :param priceCents: The asked price in cents.
   * :param quantity: The number of tickets.
   * :return: One or two readings of the price per ticket.
   */
  static readings(basis, priceCents, quantity) {
    const perTicket = { basis: "per_ticket", perTicket: priceCents, totalCents: priceCents * quantity };
    const total = { basis: "total", perTicket: Math.round(priceCents / quantity), totalCents: priceCents };
    if (basis === "per_ticket") return [perTicket];
    if (basis === "total") return [total];
    return quantity === 1 ? [perTicket] : [perTicket, total];
  }
}
