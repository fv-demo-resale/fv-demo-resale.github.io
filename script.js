// Second Seat page: the listings board and the sell form. The form, the assistant and
// the confirmation dialog all use App.page, so they share one set of rules.
import { Market } from "./js/market-data.js";

/**
 * The page object.
 */
class MarketPage {
  constructor() {
    this.market = new Market();
    this.lastCheck = null;
  }

  /**
   * :return: The board, the organizers whose terms are checked, and the last check here.
   */
  getState() {
    return {
      marketplace: "Second Seat",
      note: "Made-up resale board for a demo. Nothing is sold and no payment is taken.",
      publish_rule: "A listing for an organizer that publishes resale terms is published only when that organizer's own code finds the price within its cap. Other listings are marked unverified.",
      organizers_with_terms: Object.entries(Market.organizers()).map(([name, o]) => ({ name, site: o.site })),
      listings: this.market.publicListings(),
      version: this.market.version,
      last_check_on_this_page: this.lastCheck,
      page_facts: MarketPage.pageFacts(),
    };
  }

  /**
   * :param draft: The listing fields.
   * :return: A promise of the organizer's check, also shown on the page.
   */
  async checkDraft(draft) {
    let result;
    try {
      result = await this.market.check(MarketPage.clean(draft));
    } catch (error) {
      MarketPage.showResult("refused", "Could not reach the organizer's site, so the price was not checked. Nothing was published.", null);
      return { ok: false, reason: "Could not reach the organizer's site, so the price was not checked." };
    }
    this.lastCheck = { draft: MarketPage.clean(draft), ...result };
    MarketPage.showResult(result.publishable ? "ok" : "refused", result.reason, result.check);
    return this.lastCheck;
  }

  /**
   * :param draft: The listing fields, confirmed by the visitor.
   * :return: A promise of the published listing, or a refusal.
   */
  async publish(draft) {
    let result;
    try {
      result = await this.market.publish(MarketPage.clean(draft));
    } catch (error) {
      MarketPage.showResult("refused", "Could not reach the organizer's site, so nothing was published.", null);
      return { ok: false, reason: "Could not reach the organizer's site, so nothing was published." };
    }
    if (result.ok) {
      MarketPage.showResult("ok", `Published ${result.listing.id}. ${result.note}`, null);
      MarketPage.renderBoard(this.market.publicListings());
    } else {
      MarketPage.showResult("refused", result.reason, result.check);
    }
    return result;
  }

  /**
   * :param draft: Raw fields from a form or an agent.
   * :return: The fields the board uses, with empty ones left out.
   */
  static clean(draft) {
    const out = {
      organizer: String(draft.organizer || "").trim(),
      event_title: String(draft.event_title || "").trim(),
      tier_name: String(draft.tier_name || "").trim(),
      quantity: Number(draft.quantity),
      price: Number(draft.price),
      price_basis: draft.price_basis || "per_ticket",
    };
    if (draft.date) out.date = String(draft.date);
    if (draft.month_day) out.month_day = String(draft.month_day);
    return out;
  }

  /**
   * :return: Facts that only the page's HTML holds.
   */
  static pageFacts() {
    if (typeof document === "undefined") return {};
    const facts = {};
    for (const el of document.querySelectorAll("[data-fact]")) {
      facts[el.dataset.fact] = el.getAttribute("href") || el.textContent.trim();
    }
    return facts;
  }

  /**
   * :param listings: The board's listings.
   */
  static renderBoard(listings) {
    const box = typeof document === "undefined" ? null : document.querySelector("#board");
    if (!box) return;
    box.replaceChildren();
    for (const l of listings) {
      const card = document.createElement("article");
      card.className = "listing";
      card.id = l.id;
      const badge = document.createElement("span");
      badge.className = `badge ${l.status}`;
      badge.textContent = {
        "verified": "Within the organizer's cap for the stated tier and date",
        "unverified": "Unverified: organizer publishes no terms",
        "not checked yet": "Not checked yet: press Check prices with the organizers",
      }[l.status] || `Organizer says: ${l.status}`;
      const h3 = document.createElement("h3");
      h3.textContent = `${l.event_title}`;
      const meta = document.createElement("p");
      meta.className = "meta";
      meta.textContent = `${l.date || "date not given"} · ${l.tier_name} · ${l.quantity} ticket${l.quantity > 1 ? "s" : ""} · by ${l.organizer}`;
      const price = document.createElement("p");
      price.className = "price";
      price.textContent = `${l.price.toFixed(2)} ${l.currency || "GBP"} ${l.price_basis === "total" ? "for all" : "each"}`;
      const foot = document.createElement("p");
      foot.className = "seller";
      foot.textContent = `${l.id} · ${l.seller}`;
      card.append(badge, h3, meta, price, foot);
      box.append(card);
    }
  }

  /**
   * :param kind: "ok" or "refused".
   * :param text: The sentence to show.
   * :param check: The organizer's check, if any, for its numbers.
   */
  static showResult(kind, text, check) {
    const out = typeof document === "undefined" ? null : document.querySelector("#sell-result");
    if (!out) return;
    out.className = `sell-result ${kind}`;
    const lines = [text];
    for (const r of check?.readings || []) {
      const over = r.over_cap_total > 0 ? `${r.over_cap_total.toFixed(2)} ${check.currency} over the cap in total` : "within the cap";
      lines.push(`Asked ${r.per_ticket.toFixed(2)} ${check.currency} per ticket (${r.ratio_to_price_paid}x the listed price with fees, ${r.ratio_to_face_value}x face value); ${over}.`);
    }
    for (const flag of check?.flags || []) lines.push(`Note: ${flag}.`);
    if (check?.cap_per_ticket !== undefined && check?.cap_per_ticket !== null) {
      lines.push(`Source: ${check.organizer}'s own terms, read from its site just now.`);
    }
    out.replaceChildren(...lines.map((line) => {
      const p = document.createElement("p");
      p.textContent = line;
      return p;
    }));
  }

  /**
   * Wire the sell form to the same operations the assistant uses.
   */
  start() {
    MarketPage.renderBoard(this.market.publicListings());
    // Every badge comes from the organizer's check made on this visit, but only after the
    // visitor asks for it: the page contacts no organizer site on its own.
    const refresh = document.querySelector("#board-check");
    refresh.addEventListener("click", () => {
      refresh.disabled = true;
      refresh.textContent = "Checking with the organizers";
      this.market.refreshStatuses()
        .then(MarketPage.renderBoard)
        .catch((error) => console.error(error))
        .finally(() => {
          refresh.disabled = false;
          refresh.textContent = "Check the prices again";
        });
    });
    const form = document.querySelector("#sell-form");
    const organizers = document.querySelector("#sell-organizer");
    for (const name of [...Object.keys(Market.organizers()), "Other organizer"]) {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      organizers.append(option);
    }
    const draft = () => Object.fromEntries(new FormData(form));
    document.querySelector("#sell-check").addEventListener("click", () => {
      if (form.reportValidity()) this.checkDraft(draft());
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      // The visitor pressed Publish on the page: that is their confirmation. The
      // organizer's check still runs first, inside publish().
      this.publish(draft());
    });
  }
}

/**
 * The page's export: one page object.
 */
export class App {
  static page = new MarketPage();
}

if (typeof document !== "undefined") {
  App.page.start();
}
