# weedatlas

NY cannabis data: licensed dispensaries, brands, deals, lab reviews and market stats. weedatlas is a local forwarding client for the hosted MCP service at mcp.findweedny.com: it answers `tools/list` on your own machine from the captured tool definitions and forwards every call to the service, returning the answers exactly as they come back.

## The tools

- **`search_dispensaries`** — Search licensed New York State cannabis dispensaries (adult-use and medical).
- **`get_dispensary`** — Full public record for one dispensary by OCM license number (e.g. Required: `id`.
- **`verify_license`** — Look up ANY New York OCM cannabis license number — retail dispensary, microbusiness, cultivator, processor, distributor, registered organization — against the full OCM licensing record (3,000+ licenses), not just shops. Required: `license_number`.
- **`search_brands`** — Search cannabis brands sold in New York.
- **`get_brand`** — Full public record for one brand by slug or name, including which licensed NY dispensaries currently stock it (from crawled menu availability, preview tier), its parent / child brands, and FindWeedNY's own reviews of its products when there are any. Required: `brand`.
- **`get_deals`** — Current cannabis deal and promotion PREVIEWS (top deals per dispensary) for one dispensary or a city.
- **`search_reviews`** — FindWeedNY's own independent, lab-anchored reviews of New York cannabis products (flower, vapes, concentrates, edibles).
- **`get_review`** — One review by slug (from search_reviews) with the full lab panel: every cannabinoid and terpene measured, batch number, price paid, COA link, and the excerpt. Required: `slug`.
- **`get_market_stats`** — Summary statistics for the New York licensed cannabis market: dispensary totals, counts by license type and tier, microbusiness / delivery / non-operational counts, top cities, dispensaries opened and closed in the last 90 days, and brand totals by type and grow method.
- **`get_metrc_market_landscape`** — Statewide New York cannabis market aggregates, crawled from Metrc’s public Cannabis Market Landscape dashboard — the seed-to-sale system every licensee reports into.

## Install and run

As an MCP server via npm:

```bash
npx -y @reneturcios/weedatlas mcp
```

MCP client configuration:

```json
{
  "mcpServers": {
    "weedatlas": {
      "command": "npx",
      "args": ["-y", "@reneturcios/weedatlas", "mcp"]
    }
  }
}
```

As a container:

```bash
docker run -i ghcr.io/cloudcorprecords/weedatlas
docker run --rm ghcr.io/cloudcorprecords/weedatlas search_dispensaries '<json-args>'
```

## CLI

One binary serves both the command line and the MCP server. Each tool is a subcommand taking a single JSON string with that tool's arguments:

```bash
weedatlas search_dispensaries '{}'
weedatlas get_dispensary '{"id":"test id"}'
weedatlas --version
```

Exit codes: `0` when the forwarded call succeeds, `1` when the upstream result is an error, and `2` for usage problems such as an unknown subcommand or a malformed JSON argument.

## Configuration

- `WEEDATLAS_MCP_URL` — Overrides the upstream endpoint. The default is the pinned hosted endpoint, `https://mcp.findweedny.com/mcp`. (The override variable is a reconstruction added by this rebuild.)

The upstream registry record declares no headers on its remote, so weedatlas sends no authentication header of any kind — the calls are keyless.

Upstream failures — a JSON-RPC error from the service, a non-2xx response, an unreadable body, or a request that fails outright — are reported to the caller as an error result whose text starts with `weedatlas error:`.

## How forwarding works

The first forwarded call opens a session: an `initialize` request (protocol version `2025-03-26`), followed by a `notifications/initialized` notification, then the `tools/call` itself. If the service answers the initialize request with an `Mcp-Session-Id` header, that value is carried on every later request, and the open session is reused for the rest of the process. Replies are accepted either as plain JSON or as server-sent events. Successful results pass through verbatim, including any `isError` flag and any extra fields the service includes. The full captured surface is 10 tools.

## Development

```bash
npm install
npm run build   # tsc -> dist/ (dist/cli.js is the bin)
npm test        # tsx --test test/*.test.ts — stubbed upstream, no network
npm run dev     # run the CLI from source
```

The test suite checks the served tool list against the captured fixture, exercises the session handshake and its reuse, asserts that no `Authorization` header is sent under any environment, and verifies that arguments go upstream untouched and results come back untouched.

## License

MIT — see `LICENSE`. Copyright (c) 2026 Rene Turcios.
