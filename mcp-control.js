'use strict';

/**
 * HTTP control API (localhost) de MCP / script dieu khien Nova Browser.
 *
 * Bat khi co NOVA_MCP_PORT trong env. Token tuy chon: NOVA_MCP_TOKEN.
 * Chi bind 127.0.0.1.
 */

const http = require('node:http');

/**
 * @param {object} api
 * @param {{
 *   listTabs: () => object[],
 *   getActiveId: () => string|null,
 *   newTab: (url?: string) => string|null,
 *   closeTab: (id?: string) => boolean,
 *   activateTab: (id: string) => boolean,
 *   navigate: (id: string|null, input: string) => boolean,
 *   back: (id?: string) => boolean,
 *   forward: (id?: string) => boolean,
 *   reload: (id?: string) => boolean,
 *   viewSource: (id?: string) => Promise<string|null>,
 *   version: () => string,
 * }} api
 * @param {{ log?: (...args: any[]) => void }} [opts]
 */
function startMcpControl(api, opts = {}) {
  const log = opts.log || (() => {});
  const portRaw = process.env.NOVA_MCP_PORT;
  if (!portRaw) {
    log('mcp-control: tat (thieu NOVA_MCP_PORT)');
    return null;
  }
  const port = Number(portRaw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    log('mcp-control: NOVA_MCP_PORT khong hop le:', portRaw);
    return null;
  }

  const token = process.env.NOVA_MCP_TOKEN || '';
  const host = process.env.NOVA_MCP_HOST || '127.0.0.1';

  function json(res, code, body) {
    const data = JSON.stringify(body);
    res.writeHead(code, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(data),
    });
    res.end(data);
  }

  function unauthorized(res) {
    json(res, 401, { ok: false, error: 'unauthorized' });
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on('data', (c) => {
        size += c.length;
        if (size > 1024 * 1024) {
          reject(new Error('body too large'));
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw) return resolve({});
        try { resolve(JSON.parse(raw)); }
        catch (e) { reject(e); }
      });
      req.on('error', reject);
    });
  }

  function checkAuth(req) {
    if (!token) return true;
    const h = req.headers.authorization || '';
    if (h === 'Bearer ' + token) return true;
    if (req.headers['x-nova-token'] === token) return true;
    return false;
  }

  async function handle(req, res) {
    if (!checkAuth(req)) return unauthorized(res);

    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (req.method === 'GET' && path === '/health') {
      return json(res, 200, { ok: true, app: 'nova-browser', version: api.version() });
    }

    if (req.method === 'GET' && path === '/tabs') {
      return json(res, 200, { ok: true, activeId: api.getActiveId(), tabs: api.listTabs() });
    }

    if (req.method === 'POST') {
      let body = {};
      try { body = await readBody(req); }
      catch (e) { return json(res, 400, { ok: false, error: String(e.message || e) }); }

      try {
        if (path === '/tabs/new') {
          const id = api.newTab(body.url || '');
          return json(res, 200, { ok: !!id, id });
        }
        if (path === '/tabs/close') {
          return json(res, 200, { ok: api.closeTab(body.id) });
        }
        if (path === '/tabs/activate') {
          if (!body.id) return json(res, 400, { ok: false, error: 'id required' });
          return json(res, 200, { ok: api.activateTab(body.id) });
        }
        if (path === '/navigate') {
          if (!body.input && body.input !== '') {
            return json(res, 400, { ok: false, error: 'input required' });
          }
          api.navigate(body.id || null, String(body.input));
          return json(res, 200, { ok: true });
        }
        if (path === '/back') {
          return json(res, 200, { ok: api.back(body.id) });
        }
        if (path === '/forward') {
          return json(res, 200, { ok: api.forward(body.id) });
        }
        if (path === '/reload') {
          return json(res, 200, { ok: api.reload(body.id) });
        }
        if (path === '/view-source') {
          const id = await api.viewSource(body.id);
          return json(res, 200, { ok: !!id, id });
        }
      } catch (e) {
        return json(res, 500, { ok: false, error: String(e.message || e) });
      }
    }

    json(res, 404, { ok: false, error: 'not found' });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => {
      log('mcp-control error', String(e && e.message || e));
      try { json(res, 500, { ok: false, error: 'internal' }); } catch { /* ignore */ }
    });
  });

  server.listen(port, host, () => {
    log('mcp-control: http://' + host + ':' + port);
  });
  server.on('error', (e) => log('mcp-control listen fail', String(e.message || e)));

  return server;
}

module.exports = { startMcpControl };
