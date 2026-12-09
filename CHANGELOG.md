# Changelog

## 0.1.0 (2026-12-08)

- First release: a forwarding client for the hosted com.findweedny/findweedny MCP server (v1.2.0). All captured tools are answered locally for tools/list, and every tools/call is forwarded upstream over a streamable-HTTP JSON-RPC session (initialize, notifications/initialized, tools/call, honouring the Mcp-Session-Id header when the upstream issues one).
- Tools: `search_dispensaries`, `get_dispensary`, `verify_license`, `search_brands`, `get_brand`, `get_deals`, `search_reviews`, `get_review`, `get_market_stats`, `get_metrc_market_landscape` — the full captured surface, 10 of 10 tools.
- Upstream results pass through verbatim, including the isError flag; upstream failures surface as `weedatlas error:` text results.
- One bin serves the CLI (one subcommand per tool, plus `--version`) and the stdio MCP server (`mcp` subcommand). The registry record declares no headers on the remote, so no auth header is ever sent.
