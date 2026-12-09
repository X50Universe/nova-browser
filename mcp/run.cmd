@echo off
REM MCP stdio entry — Cursor goi file nay
set ELECTRON_RUN_AS_NODE=1
if "%NOVA_MCP_URL%"=="" set NOVA_MCP_URL=http://127.0.0.1:17331
"%~dp0..\node_modules\electron\dist\electron.exe" "%~dp0server.js"
