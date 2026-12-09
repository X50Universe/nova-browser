'use strict';

/**
 * BOT TRADE - ngan han cho Nova Browser.
 *
 * Electron main co the goi HTTP/REST cua sung tu may chu (fetch cua Electron)
 * de dat lenh / doc trang thai. Bot nen nam trong process rieng de tach khoi
 * trinh duyet: bot loi se khong doi ung dung goc.
 *
 * Cau hinh qua bien moi truong (KHONG luu key vao app):
 *   TRADING_ENABLED=true       -> bat bot (mac dinh: tat)
 *   TRADING_EXCHANGE=binance   -> binance | coinbase | ...
 *   TRADING_API_KEY=...         -> key cua ban (chua co thi bot im lang)
 *   TRADING_API_SECRET=...      -> secret cua ban
 *   TRADING_SYMBOL=BTCUSDT      -> doi tuong giao dich (mac dinh BTCUSDT)
 *   TRADING_MAX_POSITION_USD=0  -> gia tri toi da dat lenh (0 = tu cho phep)
 *
 * Nguan han an toan: khong doi lenh nao neu chua co key / chua bat.
 */

function env(name, dflt) {
  const v = process.env[name];
  return (v === undefined || v === null || v === '') ? dflt : v;
}

class Trading {
  constructor(opts = {}) {
    this.enabled = false;
    this.exchange = 'binance';
    this.apiKey = '';
    this.apiSecret = '';
    this.symbol = 'BTCUSDT';
    this.maxPositionUsd = 0;
    if (opts) {
      if (opts.enabled !== undefined) this.enabled = !!opts.enabled;
      if (opts.exchange) this.exchange = String(opts.exchange);
      if (opts.apiKey) this.apiKey = String(opts.apiKey);
      if (opts.apiSecret) this.apiSecret = String(opts.apiSecret);
      if (opts.symbol) this.symbol = String(opts.symbol);
      if (opts.maxPositionUsd !== undefined) this.maxPositionUsd = Number(opts.maxPositionUsd) || 0;
    }
    this.enabled = this.enabled || env('TRADING_ENABLED', 'false') === 'true';
    if (!this.enabled) return;
    this.exchange = env('TRADING_EXCHANGE', this.exchange);
    if (env('TRADING_API_KEY')) this.apiKey = env('TRADING_API_KEY');
    if (env('TRADING_API_SECRET')) this.apiSecret = env('TRADING_API_SECRET');
    if (env('TRADING_SYMBOL')) this.symbol = env('TRADING_SYMBOL');
    const mp = Number(env('TRADING_MAX_POSITION_USD', String(this.maxPositionUsd)) || 0);
    if (mp) this.maxPositionUsd = mp;
  }

  isReady() {
    return !!this.enabled && !!this.apiKey && !!this.apiSecret;
  }

  status() {
    return {
      enabled: this.enabled,
      exchange: this.exchange,
      symbol: this.symbol,
      ready: this.isReady(),
      hasKey: !!this.apiKey,
      hasSecret: !!this.apiSecret,
      maxPositionUsd: this.maxPositionUsd,
    };
  }
}

function createTrading(opts) {
  return new Trading(opts);
}

module.exports = { Trading, createTrading };
