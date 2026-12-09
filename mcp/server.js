#!/usr/bin/env node
'use strict';

/**
 * MCP stdio server — dieu khien Nova Browser qua HTTP control API.
 *
 * Env:
 *   NOVA_MCP_URL    bat buoc, vd http://127.0.0.1:17331
 *   NOVA_MCP_TOKEN  tuy chon (neu app bat token)
 *
 * Windows (khong can node he thong):
 *   ELECTRON_RUN_AS_NODE=1 electron.exe mcp/server.js
 */

const http = require('node:http');
const { URL } = require('node:url');

const BASE = process.env.NOVA_MCP_URL || '';
const TOKEN = process.env.NOVA_MCP_TOKEN || '';

function writeMessage(msg) {
  const json = JSON.stringify(msg);
  const body = Buffer.from(json, 'utf8');
  const header = Buffer.from('Content-Length: ' + body.length + '\r\n\r\n', 'utf8');
  process.stdout.write(Buffer.concat([header, body]));
}

function okText(text) {
  return {
    content: [{ type: 'text', text: typeof text === 'string' ? text : JSON.stringify(text, null, 2) }],
  };
}

function errText(msg) {
  return { content: [{ type: 'text', text: String(msg) }], isError: true };
}

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    if (!BASE) {
      reject(new Error('Thieu NOVA_MCP_URL. Mo Nova voi NOVA_MCP_PORT roi set URL tuong ung.'));
      return;
    }
    let u;
    try { u = new URL(path, BASE.replace(/\/?$/, '/')); }
    catch (e) { reject(e); return; }

    const payload = body == null ? null : JSON.stringify(body);
    const headers = { Accept: 'application/json' };
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (TOKEN) headers.Authorization = 'Bearer ' + TOKEN;

    const req = http.request({
      protocol: u.protocol,
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method,
      headers,
      timeout: 15000,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let data;
        try { data = raw ? JSON.parse(raw) : {}; }
        catch { reject(new Error('Invalid JSON from Nova: ' + raw.slice(0, 200))); return; }
        if (res.statusCode >= 400) {
          reject(new Error((data && data.error) || ('HTTP ' + res.statusCode)));
          return;
        }
        resolve(data);
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout talking to Nova')); });
    if (payload) req.write(payload);
    req.end();
  });
}

const TOOLS = [
  {
    name: 'nova_health',
    description: 'Kiem tra Nova Browser control API co song khong',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'nova_list_tabs',
    description: 'Liet ke tat ca tab Nova (id, title, url, active)',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'nova_new_tab',
    description: 'Mo tab moi, co the kem URL',
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'URL hoac tu khoa tim kiem' } },
      additionalProperties: false,
    },
  },
  {
    name: 'nova_close_tab',
    description: 'Dong tab theo id (mac dinh: tab dang active)',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'nova_activate_tab',
    description: 'Chuyen sang tab theo id',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'nova_navigate',
    description: 'Dieu huong tab den URL / tu khoa (mac dinh tab active)',
    inputSchema: {
      type: 'object',
      properties: {
        input: { type: 'string', description: 'URL hoac tu khoa' },
        id: { type: 'string', description: 'Tab id (tuy chon)' },
      },
      required: ['input'],
      additionalProperties: false,
    },
  },
  {
    name: 'nova_back',
    description: 'Back tren tab (view-source quay lai trang dang xem)',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'nova_forward',
    description: 'Forward tren tab',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'nova_reload',
    description: 'Tai lai trang',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'nova_view_source',
    description: 'Xem ma nguon trang hien tai trong cung tab',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      additionalProperties: false,
    },
  },
];

async function callTool(name, args = {}) {
  switch (name) {
    case 'nova_health':
      return okText(await request('GET', '/health'));
    case 'nova_list_tabs':
      return okText(await request('GET', '/tabs'));
    case 'nova_new_tab':
      return okText(await request('POST', '/tabs/new', { url: args.url || '' }));
    case 'nova_close_tab':
      return okText(await request('POST', '/tabs/close', { id: args.id }));
    case 'nova_activate_tab':
      return okText(await request('POST', '/tabs/activate', { id: args.id }));
    case 'nova_navigate':
      return okText(await request('POST', '/navigate', { id: args.id, input: args.input }));
    case 'nova_back':
      return okText(await request('POST', '/back', { id: args.id }));
    case 'nova_forward':
      return okText(await request('POST', '/forward', { id: args.id }));
    case 'nova_reload':
      return okText(await request('POST', '/reload', { id: args.id }));
    case 'nova_view_source':
      return okText(await request('POST', '/view-source', { id: args.id }));
    default:
      return errText('Unknown tool: ' + name);
  }
}

function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return;

  if (msg.method && msg.id === undefined) return; // notification

  if (!msg.method) return;
  const id = msg.id;

  if (msg.method === 'initialize') {
    writeMessage({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'nova-browser', version: '1.0.0' },
      },
    });
    return;
  }

  if (msg.method === 'ping') {
    writeMessage({ jsonrpc: '2.0', id, result: {} });
    return;
  }

  if (msg.method === 'tools/list') {
    writeMessage({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    return;
  }

  if (msg.method === 'tools/call') {
    const name = msg.params && msg.params.name;
    const args = (msg.params && msg.params.arguments) || {};
    callTool(name, args)
      .then((result) => writeMessage({ jsonrpc: '2.0', id, result }))
      .catch((e) => writeMessage({ jsonrpc: '2.0', id, result: errText(e.message || e) }));
    return;
  }

  writeMessage({
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: 'Method not found: ' + msg.method },
  });
}

// Content-Length framing (MCP stdio)
let buffer = Buffer.alloc(0);
process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (true) {
    const headerEnd = buffer.indexOf('\r\n\r\n');
    if (headerEnd < 0) break;
    const header = buffer.slice(0, headerEnd).toString('utf8');
    const match = /Content-Length:\s*(\d+)/i.exec(header);
    if (!match) {
      buffer = buffer.slice(headerEnd + 4);
      continue;
    }
    const len = Number(match[1]);
    const start = headerEnd + 4;
    if (buffer.length < start + len) break;
    const body = buffer.slice(start, start + len).toString('utf8');
    buffer = buffer.slice(start + len);
    try { handleMessage(JSON.parse(body)); }
    catch (e) {
      writeMessage({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: ' + e.message } });
    }
  }
});

process.stdin.on('end', () => process.exit(0));
process.stderr.write('nova-mcp ready url=' + (BASE || '<missing NOVA_MCP_URL>') + '\n');
