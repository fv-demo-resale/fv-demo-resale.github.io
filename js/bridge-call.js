// Calls a read that another agent site shares through its action bridge, from this
// site's own code, with the spec runtime's bridge client. The other site's code runs on
// its own origin, in a hidden frame, so its numbers come from its code, not from a model.
// Only reads: a write would need the other site's own window and the visitor's click.
import { ActionBridgeClient } from "../runtime/action-transport.js";

/**
 * One hidden-frame connection per call, closed when the call ends.
 */
export class BridgeCall {
  /** Counter for request ids, which a bridge refuses to see twice. */
  static seq = 0;

  /**
   * Run one shared read on another site.
   *
   * :param bridgeUrl: The other site's bridge page, such as https://host/bridge/action-bridge.html.
   * :param name: The shared action's name.
   * :param args: The action's arguments, checked against its schema by the other site.
   * :param label: The other site's name, for the runtime's messages.
   * :return: A promise of the other site's result.
   * :raises Error: When the bridge cannot be reached or refuses.
   */
  static async read(bridgeUrl, name, args, label) {
    const client = new ActionBridgeClient(bridgeUrl, label);
    try {
      // false: a hidden frame. A read never needs the visitor's click.
      await client.connect(false);
      const requestId = `fv-${Date.now()}-${++BridgeCall.seq}`;
      return await client.request("execute", { name, args, requestId });
    } finally {
      client.dispose();
    }
  }
}
