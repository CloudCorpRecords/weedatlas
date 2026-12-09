/**
 * weedatlas core: a forwarding client for the hosted
 * MCP server at https://mcp.findweedny.com/mcp.
 *
 * No data of the upstream service lives on this machine.
 * tools/list is answered from the literal definitions
 * below, which reproduce a live capture of the upstream
 * server word for word (name, title where captured,
 * description and inputSchema exactly as captured). A
 * tools/call travels upstream over a streamable-HTTP
 * JSON-RPC session: an initialize POST, a
 * notifications/initialized POST, then the tools/call
 * POST, carrying the Mcp-Session-Id response header on
 * later requests when the upstream issues one. The
 * session opens lazily on the first forwarded call and
 * is reused for the client's lifetime.
 *
 * The endpoint is pinned to https://mcp.findweedny.com/mcp
 * and may be replaced with the WEEDATLAS_MCP_URL
 * environment variable (that override is a labelled
 * reconstruction). The registry record declares NO
 * headers on the remote: no auth header is ever sent,
 * under any environment.
 *
 * A successful upstream result is returned exactly as
 * received, isError flag and extra fields included.
 * Failures — an upstream JSON-RPC error, a non-2xx
 * status, a body that cannot be parsed, or a fetch
 * that throws or times out — become an isError result
 * whose text begins with `weedatlas error:` (that
 * rendering is a labelled reconstruction). Replies may
 * be plain JSON or SSE (`data:` lines); the JSON-RPC
 * message whose id matches the request wins.
 */
import type {
  FetchFn,
  FetchResponseLike,
  ForwardDeps,
  ToolArgs,
  ToolDef,
  ToolResult,
} from "./types.js";

export const VERSION = "0.1.0";

export const DEFAULT_ENDPOINT_URL = "https://mcp.findweedny.com/mcp";

export const DEFAULT_TIMEOUT_MS = 30000;

export const PROTOCOL_VERSION = "2025-03-26";

/* ------------------------------------------------------------------ */
/* Tool definitions (tools/list literals, verbatim from the live       */
/* capture in harness/fixtures/findweedny-tools.json;        */
/* generated programmatically by parsing and re-serialising the        */
/* fixture JSON, never retyped)                                        */
/* ------------------------------------------------------------------ */

export const TOOL_DEFS: ToolDef[] = [
  {
    "description": "Search licensed New York State cannabis dispensaries (adult-use and medical). Free-text `query` is ranked and typo-tolerant (name, DBA, city, neighborhood, address, ZIP, license) and may include the site search operators (zip: city: county: neighborhood: brand: product: is:open|operating|delivery|micro|medical|verified|closed radius:N — quote multi-word values). Structured filters do the same thing explicitly. NOTE: `brand` filters against the PUBLIC availability preview (≤10 listed stores per brand); the result's `brandAvailability` block gives the true known count and, with `city`/`county`, how many stores there stock the brand even when none are listed — never conclude \"nobody in X carries it\" from an empty list. Sort by relevance (default with a query), distance (default when near is given), name, or recently_opened. Returns compact rows; each row has a citable `url`, Google rating/review count when known, `openNow` + `hoursToday` from posted hours (New York time), and a `closure` object (date, reason, temporary) when a shop has closed.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "query": {
          "type": "string",
          "description": "Ranked, typo-tolerant search over name/DBA/city/neighborhood/address/ZIP/license; accepts operators, e.g. \"housing works\", \"gotham zip:100\", \"brand:ayrloom is:open\""
        },
        "brand": {
          "type": "string",
          "description": "Only dispensaries stocking this brand (name or alias)"
        },
        "open_now": {
          "type": "boolean",
          "description": "Only dispensaries open right now by posted hours"
        },
        "verified": {
          "type": "boolean",
          "description": "Only owner-verified / claimed listings"
        },
        "city": {
          "type": "string",
          "description": "Exact city name, case-insensitive (e.g. \"Buffalo\")"
        },
        "county": {
          "type": "string",
          "description": "Exact county name, case-insensitive"
        },
        "neighborhood": {
          "type": "string",
          "description": "NYC neighborhood name or slug"
        },
        "zip": {
          "type": "string",
          "description": "5-digit ZIP code"
        },
        "near": {
          "type": "object",
          "description": "Filter/sort by distance from a point (results gain a `distance` in miles)",
          "properties": {
            "lat": {
              "type": "number",
              "description": "Latitude in decimal degrees"
            },
            "lng": {
              "type": "number",
              "description": "Longitude in decimal degrees (negative in New York)"
            },
            "radius_miles": {
              "type": "number",
              "description": "Search radius in miles, default 25"
            }
          },
          "required": [
            "lat",
            "lng"
          ]
        },
        "delivery": {
          "type": "boolean",
          "description": "Only dispensaries that offer delivery"
        },
        "medical": {
          "type": "boolean",
          "description": "Only dispensaries serving medical patients"
        },
        "microbusiness": {
          "type": "boolean",
          "description": "Only microbusiness licensees"
        },
        "sort": {
          "type": "string",
          "enum": [
            "relevance",
            "distance",
            "name",
            "recently_opened"
          ],
          "description": "Default: relevance with a query, distance with near, otherwise name"
        },
        "limit": {
          "type": "number",
          "description": "Max rows, default 10, cap 50"
        },
        "offset": {
          "type": "number",
          "description": "Rows to skip for paging: the result echoes `total` and `offset`, so request offset + limit for the next page"
        }
      }
    },
    "name": "search_dispensaries",
    "title": "Search NY dispensaries"
  },
  {
    "description": "Full public record for one dispensary by OCM license number (e.g. \"OCM-CAURD-23-000023\"), verified alias, or legacy id. Includes hours, description, and license dates.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string",
          "description": "License number, alias, or legacy id"
        }
      },
      "required": [
        "id"
      ]
    },
    "name": "get_dispensary",
    "title": "Get dispensary details"
  },
  {
    "description": "Look up ANY New York OCM cannabis license number — retail dispensary, microbusiness, cultivator, processor, distributor, registered organization — against the full OCM licensing record (3,000+ licenses), not just shops. Returns the license type, status, holder, dates, county, and for cultivators the grow method; links the matching dispensary listing and brand when we have them. A partial number, application number, or company name returns candidates in `similar`. Use it to answer \"is this a real licensed NY business\" and \"who holds this license\".",
    "inputSchema": {
      "type": "object",
      "properties": {
        "license_number": {
          "type": "string",
          "description": "OCM license number (e.g. \"OCM-CAURD-23-000023\", \"OCM-PROC-24-000096\"), application number, or part of one; a company name also works"
        }
      },
      "required": [
        "license_number"
      ]
    },
    "name": "verify_license",
    "title": "Verify a NY OCM cannabis license"
  },
  {
    "description": "Search cannabis brands sold in New York. Filter by name, product category (e.g. flower, vapes, edibles, pre-rolls), brand type (local / national / mso), New York origin, microbusiness licensees, grow method (indoor / outdoor / mixed-light / combination — from OCM cultivator licenses; \"sun-grown\" and \"greenhouse\" accepted as aliases), ownership certification (woman-owned, veteran-owned, bipoc-owned, social-equity…), tag, or parent brand (the house that owns it — e.g. which brands PharmaCann or 1 Off run in NY). Rows include growType, licenseType, certifications, tags and how many dispensaries stock the brand.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "query": {
          "type": "string",
          "description": "Substring match on brand name"
        },
        "category": {
          "type": "string",
          "description": "Product category, e.g. \"vapes\""
        },
        "type": {
          "type": "string",
          "enum": [
            "local",
            "national",
            "mso"
          ],
          "description": "Brand type: local (NY), national, or multi-state operator"
        },
        "ny_based": {
          "type": "boolean",
          "description": "Only brands headquartered / grown in New York"
        },
        "microbusiness": {
          "type": "boolean",
          "description": "Only brands holding a NY microbusiness license"
        },
        "grow_type": {
          "type": "string",
          "enum": [
            "indoor",
            "outdoor",
            "mixed-light",
            "combination",
            "sun-grown",
            "greenhouse"
          ],
          "description": "Cultivation method from OCM license data. sun-grown = outdoor; greenhouse = mixed-light or combination"
        },
        "certification": {
          "type": "string",
          "description": "Ownership/impact certification, e.g. \"woman-owned\", \"veteran-owned\", \"bipoc-owned\", \"social-equity\""
        },
        "tag": {
          "type": "string",
          "description": "Catalog tag, e.g. \"craft\", \"small-batch\", \"living-soil\", \"hudson-valley\""
        },
        "parent": {
          "type": "string",
          "description": "Only brands owned by this parent brand / house (slug or name), e.g. \"1-off\", \"PharmaCann\", \"GTI\""
        },
        "limit": {
          "type": "number",
          "description": "Max rows, default 10, cap 50"
        },
        "offset": {
          "type": "number",
          "description": "Rows to skip for paging: the result echoes `total` and `offset`, so request offset + limit for the next page"
        }
      }
    },
    "name": "search_brands",
    "title": "Search NY cannabis brands"
  },
  {
    "description": "Full public record for one brand by slug or name, including which licensed NY dispensaries currently stock it (from crawled menu availability, preview tier), its parent / child brands, and FindWeedNY's own reviews of its products when there are any.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "brand": {
          "type": "string",
          "description": "Brand slug or name"
        }
      },
      "required": [
        "brand"
      ]
    },
    "name": "get_brand",
    "title": "Get brand details + where to buy"
  },
  {
    "description": "Current cannabis deal and promotion PREVIEWS (top deals per dispensary) for one dispensary or a city. The full deal feed requires a free account at findweedny.com.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "dispensary_id": {
          "type": "string",
          "description": "OCM license number"
        },
        "city": {
          "type": "string",
          "description": "City name (returns up to 5 dispensaries with deals)"
        },
        "limit": {
          "type": "number",
          "description": "Max deals per dispensary, default 6, cap 10"
        }
      }
    },
    "name": "get_deals",
    "title": "Get current deal previews"
  },
  {
    "description": "FindWeedNY's own independent, lab-anchored reviews of New York cannabis products (flower, vapes, concentrates, edibles). Every review has a 1–5 rating and, for cannabis products, the COA numbers: THC %, total terpenes %, top terpenes, plus a link to the certificate of analysis. Filter by brand, product type, strain, cultivation method, or minimum rating; sort by date, rating, or terpenes. Use this for \"is brand X any good\", \"best-tested flower\", or \"most terpene-rich vape\" questions. Rows carry an excerpt and a `url` to the full review.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "query": {
          "type": "string",
          "description": "Text match on title, product, brand, or strain"
        },
        "brand": {
          "type": "string",
          "description": "Brand name or slug"
        },
        "product_type": {
          "type": "string",
          "enum": [
            "flower",
            "vape",
            "concentrate",
            "edible",
            "accessory",
            "dispensary"
          ],
          "description": "Kind of product reviewed"
        },
        "strain": {
          "type": "string",
          "description": "Strain or type, e.g. \"hybrid\", \"sativa\", \"indica\", or a strain name"
        },
        "cultivation": {
          "type": "string",
          "enum": [
            "indoor",
            "outdoor",
            "mixed-light",
            "greenhouse"
          ],
          "description": "How the flower was grown, when the review records it"
        },
        "min_rating": {
          "type": "number",
          "description": "1–5"
        },
        "sort": {
          "type": "string",
          "enum": [
            "date",
            "rating",
            "terpenes",
            "thc"
          ],
          "description": "Default date (newest first)"
        },
        "limit": {
          "type": "number",
          "description": "Max rows, default 10, cap 50"
        },
        "offset": {
          "type": "number",
          "description": "Rows to skip for paging: the result echoes `total` and `offset`, so request offset + limit for the next page"
        }
      }
    },
    "name": "search_reviews",
    "title": "Search FindWeedNY product reviews"
  },
  {
    "description": "One review by slug (from search_reviews) with the full lab panel: every cannabinoid and terpene measured, batch number, price paid, COA link, and the excerpt. Full review text stays on the linked page.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "slug": {
          "type": "string",
          "description": "Review slug, e.g. \"1slice-superboof-flower\""
        }
      },
      "required": [
        "slug"
      ]
    },
    "name": "get_review",
    "title": "Get one FindWeedNY review"
  },
  {
    "description": "Summary statistics for the New York licensed cannabis market: dispensary totals, counts by license type and tier, microbusiness / delivery / non-operational counts, top cities, dispensaries opened and closed in the last 90 days, and brand totals by type and grow method.",
    "inputSchema": {
      "type": "object",
      "properties": {}
    },
    "name": "get_market_stats",
    "title": "NY cannabis market stats"
  },
  {
    "description": "Statewide New York cannabis market aggregates, crawled from Metrc’s public Cannabis Market Landscape dashboard — the seed-to-sale system every licensee reports into. Use it for market-size and trend questions (how much does NY sell a month, which regions and product categories, how many licenses exist and how fast are they being issued, what share of lab tests pass). Returns a `summary` of the four headline numbers plus a `metrics` array: monthly retail sales, cumulative sales, units sold, transaction count, basket size, average price per unit, lab test volume and pass rate, retail sales by region and by product category, active licenses by type and by region, monthly new licenses and cumulative license growth. Narrow it with `section` or `metric`; `metricsAvailable` always lists everything in the snapshot. This is dashboard-level aggregate data, not transaction-level Metrc records, and license counts may differ from NY OCM totals. For dispensary-by-dispensary counts use get_market_stats instead.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "section": {
          "type": "string",
          "enum": [
            "market_overview",
            "license_activity"
          ],
          "description": "Only metrics from this dashboard tab."
        },
        "metric": {
          "type": "array",
          "items": {
            "type": "string"
          },
          "description": "Only these metric names (see metricsAvailable), e.g. [\"retail_sales_by_region\"]."
        }
      },
      "additionalProperties": true
    },
    "name": "get_metrc_market_landscape",
    "title": "Get Metrc NY market landscape"
  }
];

export const TOOL_NAMES = TOOL_DEFS.map((t) => t.name);

/** Whether `name` belongs to the captured surface. */
export function isKnownTool(name: string): boolean {
  return TOOL_NAMES.includes(name);
}

/* ------------------------------------------------------------------ */
/* Forwarding client                                                   */
/* ------------------------------------------------------------------ */

function errorResult(detail: string): ToolResult {
  return {
    content: [{ type: "text", text: `weedatlas error: ${detail}` }],
    isError: true,
  };
}

function rpcErrorMessage(error: unknown): string {
  if (error !== null && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message !== "") return message;
    return JSON.stringify(error);
  }
  return String(error);
}

/**
 * Read a JSON-RPC response body, tolerating SSE framing.
 * Returns the message whose id matches `expectedId` when
 * present, otherwise the last parseable message, otherwise
 * null when nothing in the body parses.
 */
export function parseRpcBody(
  text: string,
  expectedId?: number,
): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const candidates: Record<string, unknown>[] = [];
  const tryPush = (payload: string): void => {
    try {
      const parsed: unknown = JSON.parse(payload);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        candidates.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Not a JSON payload; skip this candidate.
    }
  };
  if (trimmed.includes("data:")) {
    for (const line of trimmed.split("\n")) {
      const t = line.trim();
      if (!t.startsWith("data:")) continue;
      const payload = t.slice("data:".length).trim();
      if (payload !== "" && payload !== "[DONE]") tryPush(payload);
    }
  } else {
    tryPush(trimmed);
  }
  if (candidates.length === 0) return null;
  if (expectedId !== undefined) {
    const match = candidates.find((c) => c.id === expectedId);
    if (match !== undefined) return match;
  }
  return candidates[candidates.length - 1];
}

async function defaultFetch(
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
): Promise<FetchResponseLike> {
  return fetch(url, init) as unknown as FetchResponseLike;
}

/**
 * A forwarding client holding a single upstream session,
 * opened lazily on first use and reused from then on
 * (for the process lifetime in the MCP server, or for a
 * single invocation in the CLI).
 */
export class WeedatlasClient {
  private readonly deps: ForwardDeps;
  private sessionId: string | null = null;
  private ready = false;
  private sessionPromise: Promise<void> | null = null;
  private idCounter = 0;

  constructor(deps: ForwardDeps = {}) {
    this.deps = deps;
  }

  private fetchFn(): FetchFn {
    return this.deps.fetchFn ?? defaultFetch;
  }

  private endpointUrl(): string {
    if (this.deps.url && this.deps.url.trim() !== "") return this.deps.url.trim();
    const raw = (this.deps.env ?? process.env).WEEDATLAS_MCP_URL;
    if (raw && raw.trim() !== "") return raw.trim();
    return DEFAULT_ENDPOINT_URL;
  }

  private timeoutMs(): number {
    if (typeof this.deps.timeoutMs === "number" && this.deps.timeoutMs > 0) {
      return this.deps.timeoutMs;
    }
    return DEFAULT_TIMEOUT_MS;
  }

  private nextId(): number {
    this.idCounter += 1;
    return this.idCounter;
  }

  private async post(
    body: unknown,
    withSession: boolean,
  ): Promise<FetchResponseLike> {
    // The registry record declares NO headers on the remote:
    // no Authorization (or any other auth) header is ever sent.
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (withSession && this.sessionId !== null) {
      headers["Mcp-Session-Id"] = this.sessionId;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs());
    try {
      return await this.fetchFn()(this.endpointUrl(), {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async ensureSession(): Promise<void> {
    if (this.ready) return;
    if (this.sessionPromise === null) {
      this.sessionPromise = (async () => {
        const initId = this.nextId();
        const initRes = await this.post(
          {
            jsonrpc: "2.0",
            id: initId,
            method: "initialize",
            params: {
              protocolVersion: PROTOCOL_VERSION,
              capabilities: {},
              clientInfo: { name: "weedatlas", version: VERSION },
            },
          },
          false,
        );
        const sessionId = initRes.headers.get("mcp-session-id");
        if (sessionId) this.sessionId = sessionId;
        const initText = await initRes.text();
        const initParsed = parseRpcBody(initText, initId);
        if (initParsed !== null && initParsed.error) {
          throw new Error(rpcErrorMessage(initParsed.error));
        }
        if (initRes.status < 200 || initRes.status >= 300) {
          throw new Error(`HTTP ${initRes.status}`);
        }
        if (initParsed === null && initText.trim() !== "") {
          throw new Error("malformed response");
        }
        const initializedRes = await this.post(
          { jsonrpc: "2.0", method: "notifications/initialized" },
          true,
        );
        try {
          await initializedRes.text();
        } catch {
          // Nothing needed from the notification response body.
        }
        this.ready = true;
      })();
    }
    try {
      await this.sessionPromise;
    } catch (err) {
      this.sessionPromise = null;
      this.sessionId = null;
      throw err;
    }
  }

  /** Forward one tool call; upstream failures come back as isError results. */
  async callTool(name: string, args: ToolArgs): Promise<ToolResult> {
    try {
      await this.ensureSession();
    } catch (err) {
      return errorResult(err instanceof Error ? err.message : String(err));
    }

    const callId = this.nextId();
    let callRes: FetchResponseLike;
    try {
      callRes = await this.post(
        {
          jsonrpc: "2.0",
          id: callId,
          method: "tools/call",
          params: { name, arguments: args ?? {} },
        },
        true,
      );
    } catch (err) {
      return errorResult(
        `request failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const parsed = parseRpcBody(await callRes.text(), callId);
    if (parsed !== null && parsed.error) {
      return errorResult(rpcErrorMessage(parsed.error));
    }
    if (callRes.status < 200 || callRes.status >= 300) {
      return errorResult(`HTTP ${callRes.status}`);
    }
    if (parsed === null) return errorResult("malformed response");
    const result = parsed.result as ToolResult | undefined;
    if (result === undefined || result === null || typeof result !== "object") {
      return errorResult("malformed response");
    }
    // Hand the upstream result back exactly as received.
    return result;
  }
}

/** Build a forwarding client; tests inject a fake fetch and env through deps. */
export function createClient(deps: ForwardDeps = {}): WeedatlasClient {
  return new WeedatlasClient(deps);
}

/** One-shot helper: a fresh client for a single call (the CLI path). */
export async function callTool(
  name: string,
  args: ToolArgs,
  deps: ForwardDeps = {},
): Promise<ToolResult> {
  return new WeedatlasClient(deps).callTool(name, args);
}
