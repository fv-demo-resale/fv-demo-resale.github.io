// Where the three demo sites live. Locally each runs on its own host name, so the
// browser treats them as separate origins, as on the web.

/**
 * The demo sites' addresses, for local checks and for the public hosts.
 */
export class Places {
  static LOCAL = {
    hall: "http://127.0.0.1:8080",
    pier: "http://127.0.0.1:8084",
    resale: "http://localhost:8081",
    checker: "http://[::1]:8083",
  };

  static PUBLIC = {
    hall: "https://fv-demo-hall.github.io",
    pier: "https://fv-demo-pier.github.io",
    resale: "https://fv-demo-resale.github.io",
    checker: "https://namkg-blip.github.io/face-value",
  };

  /**
   * :param host: The page's host name, or null outside a browser.
   * :return: The set of addresses for this environment.
   */
  static all(host = typeof location === "undefined" ? null : location.hostname) {
    const local = host === null || ["127.0.0.1", "localhost", "[::1]", "::1"].includes(host);
    return local ? Places.LOCAL : Places.PUBLIC;
  }

  /**
   * :return: The organizers whose terms the demo marketplace and checker read, by name.
   */
  static organizers() {
    const { hall, pier } = Places.all();
    return {
      "Fernquay Music Hall": {
        site: `${hall}/`,
        bridge: `${hall}/bridge/action-bridge.html`,
        network: `${hall}/fernquay_music_hall`,
      },
      "Pier Nine Comedy": {
        site: `${pier}/`,
        bridge: `${pier}/bridge/action-bridge.html`,
        network: `${pier}/pier_nine_comedy`,
      },
    };
  }

  /**
   * :return: The marketplaces whose public listings the checker reads, by name.
   */
  static marketplaces() {
    const resale = Places.all().resale;
    return {
      "Second Seat": {
        site: `${resale}/`,
        bridge: `${resale}/bridge/action-bridge.html`,
        network: `${resale}/second_seat`,
      },
    };
  }
}
