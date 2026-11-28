# Reviewed local MCP connection check

Monitor & tools can check one reviewed local Streamable HTTP MCP profile using the pinned `openclaw mcp probe reviewed-catalog --json` command. Only the configured Creator can grant, check, or revoke this access. A grant expires after 15 minutes and is bound to that account, installed CLI, private profile and endpoint. Changing the endpoint requires fresh consent. The browser receives only availability and grant status. It receives no tool names, transport addresses, messages, or credentials.

## Offline configuration contract

The adapter is off without `JARVIS_MCP_OPENCLAW`. For approved later integration supply:

- `JARVIS_MCP_OPENCLAW` as the absolute path to the reviewed OpenClaw executable.
- `JARVIS_MCP_STATE` as a dedicated owner-only absolute profile outside Git.
- `JARVIS_MCP_CREATOR` as the exact Creator account name, or let it use the configured chat Creator.
- A private `openclaw.json` containing exactly the shape below, with a dedicated approved port.

```json
{
  "mcp": {
    "servers": {
      "reviewed-catalog": {
        "transport": "streamable-http",
        "url": "http://127.0.0.1:20486/mcp"
      }
    }
  }
}
```

Keep the profile free of credentials and other connector, plugin or process configuration. Use only an operator-reviewed endpoint with outbound network restrictions and no redirects to external services. Keep its port separate from the product, Creator Gateway and inventories. It does not connect to the customer runtime.

Select **Allow connection check**, then **Check connection**. The command starts a bounded OpenClaw discovery and waits for cleanup. It never invokes a discovered tool. **Revoke access** prevents new probes, aborts a probe already in progress and discards its outcome. Reissuing a grant also invalidates older probes. Existing grants issued under the former endpoint-only identity need a fresh review. Opening a third-party provider consent screen, acquiring credentials, connecting a provider, and invoking tools are outside this release slice.

Local fixtures cover exact CLI arguments, consent, expiry, revocation, forbidden capability requests, projections and changed endpoints. Acceptance with the pinned executable and an actual MCP server remains pending.
