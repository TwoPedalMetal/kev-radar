// Run by hand: node knowledge/kev-data-integrator/examples/check-live-feed.mjs
// Fetches the real feed and runs the same validation as the unit tests.
import { parseCatalog } from "./kev-validate.mjs";

const URL_ = "https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json";
const res = await fetch(URL_, { signal: AbortSignal.timeout(20_000) });
console.log("status", res.status, "content-type", res.headers.get("content-type"),
  "cors", res.headers.get("access-control-allow-origin"), "cache", res.headers.get("cache-control"));
const { catalogVersion, entries, dropped } = parseCatalog(await res.json());
console.log("catalogVersion", catalogVersion, "valid", entries.length, "dropped", dropped.length);
