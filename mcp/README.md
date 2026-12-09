# Nova Browser MCP

MCP stdio de Cursor (hoac client khac) dieu khien Nova Browser.

## Bat API trong Nova

```powershell
$env:NOVA_MCP_PORT = "17331"
# tuy chon: $env:NOVA_MCP_TOKEN = "secret"
npm start
# hoac: electron .
```

Health check: `http://127.0.0.1:17331/health`

## Dang ky Cursor (`~/.cursor/mcp.json`)

```json
"nova-browser": {
  "command": "C:/path/to/nova/node_modules/electron/dist/electron.exe",
  "args": ["C:/path/to/nova/mcp/server.js"],
  "env": {
    "ELECTRON_RUN_AS_NODE": "1",
    "NOVA_MCP_URL": "http://127.0.0.1:17331"
  }
}
```

Roi **Reload MCP** trong Cursor. Nova phai dang chay voi `NOVA_MCP_PORT`.

## Tools

| Tool | Viecs |
|------|--------|
| `nova_health` | Ping API |
| `nova_list_tabs` | Liet ke tab |
| `nova_new_tab` | Tab moi |
| `nova_close_tab` | Dong tab |
| `nova_activate_tab` | Chuyen tab |
| `nova_navigate` | Mo URL / tim kiem |
| `nova_back` / `nova_forward` / `nova_reload` | Dieu huong |
| `nova_view_source` | Xem ma nguon (cung tab) |
