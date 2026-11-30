# Second Seat (demo resale marketplace)

A made-up resale board. Before a listing goes up, its code opens the event organizer's action bridge in a hidden frame and asks the organizer's own code whether the price is within the organizer's published cap. Over the cap, the listing is refused with the organizer's reason. The assistant can also ask the organizer's agent about an event's terms, after the visitor agrees on a consent card.

Part of **Face Value**, an entry to the Open Agentic Web Challenge. Start at the checker: https://namkg-blip.github.io/face-value/ and its source: https://github.com/namkg-blip/face-value

- Site: https://fv-demo-resale.github.io/
- Agent network: https://fv-demo-resale.github.io/second_seat
- Shared reads (bridge, every site): `get_market_state`, `get_listing`
- Partner it calls: Fernquay Music Hall (https://fv-demo-hall.github.io/fernquay_music_hall)

Nothing is sold and no payment is taken. Listings live in the browser tab. The `runtime/` folder is Cognizant AI Lab's browser runtime from https://github.com/cognizant-ai-labs/agentic-web, unchanged, under the Apache License 2.0 (LICENSE). The rest is under the same license.
