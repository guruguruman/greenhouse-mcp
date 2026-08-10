# greenhouse-mcp

Thin CLI and MCP wrapper for the public Greenhouse Job Board API.

This project is intentionally thin: `src/client.ts` owns Greenhouse API access,
while the CLI and MCP server share the same client and tool modules.

## Scope

- Uses Greenhouse Job Board API GET endpoints only.
- Does not submit applications or call write endpoints.
- Requires a Greenhouse board token such as `stripe`, unless
  `GREENHOUSE_BOARD_TOKEN` is configured.
- Search is local filtering over one board's public job posts; this wrapper does
  not discover board tokens.

Official docs:

- [Greenhouse Job Board API](https://developer.greenhouse.io/job-board.html)
- [Greenhouse API overview](https://support.greenhouse.io/hc/en-us/articles/10568627186203-Greenhouse-API-overview)

## Setup

```bash
bun install
cp .env.example .env
bun run check
bun run test
```

Optional `.env`:

```bash
GREENHOUSE_API_BASE_URL=https://boards-api.greenhouse.io/v1/
GREENHOUSE_BOARD_TOKEN=stripe
GREENHOUSE_USER_AGENT=greenhouse-mcp/0.1.0
GREENHOUSE_REQUEST_TIMEOUT_MS=15000
```

## CLI

```bash
bun run cli -- config
bun run cli -- health
bun run cli -- list --board-token stripe --limit 10
bun run cli -- search --board-token stripe --query "software engineer" --limit 5
bun run cli -- get --id stripe:7532733
```

CLI output is JSON on stdout. Diagnostics and errors go to stderr.

## MCP

Local stdio transport:

```bash
bun run mcp:stdio
```

Streamable HTTP transport for local/remote testing:

```bash
PORT=3000 bun run mcp:http
```

Inspector:

```bash
bun run inspect
```

## Tools

- `config`: inspect local wrapper settings without upstream calls.
- `health`: check the configured default board when `GREENHOUSE_BOARD_TOKEN` is
  set.
- `list`: list public jobs for one board. Cursor is a numeric offset over the
  current API response.
- `search`: fetch one board and locally match query terms against title,
  location, departments, offices, metadata, and content.
- `get`: fetch one job post by numeric id plus board token, or by composite id
  like `stripe:7532733`.

## Testing

```bash
bun run check
bun run test
bun run cli -- list --board-token stripe --limit 1
```

Mock tests cover request construction, local search, pagination, validation, and
MCP server creation. Live smoke should stay tiny: one board, one or two items.

## Container runtime

The HTTP server binds to loopback by default. A container bind to all interfaces
requires an explicit `MCP_ALLOWED_HOSTS` boundary. Runtime probes are available
at `GET /health/live` and `GET /health/ready`.

The digest-pinned Dockerfile builds a `linux/amd64` production image and runs as
a non-root user. Edo deployment is owned by `private-mcp-gateway-ops`; dormant
services publish no host port and receive no production credential.

Local container smoke:

```bash
docker buildx build --platform linux/amd64 --load -t greenhouse-mcp:local .
docker run --rm --read-only --tmpfs /tmp:rw,noexec,nosuid,size=16m \\
  -e MCP_ALLOWED_HOSTS=localhost,127.0.0.1 \\
  -p 127.0.0.1:3000:3000 greenhouse-mcp:local
```
