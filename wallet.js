'use strict';

/**
 * VÍ BLOCKCHAIN (vi the / crypto wallet) - ngan han cho Nova Browser.
 *
 * Khi tiep thuong: goi provider (MetaMask / Coinbase Wallet / ...)
 * tu renderer qua bridge, hoac tu main qua provider SDK.
 *
 * Cau hinh qua env (KHONG luu secret/private key vao app):
 *   WALLET_ENABLED=true
 *   WALLET_PROVIDER=metamask
 *   WALLET_CHAIN=ethereum
 *   WALLET_ADDRESS=...
 *
 * Ngan han an toan: khong luu private key, khong tu dat lenh.
 */

function env(name, dflt) {
  const v = process.env[name];
  return (v === undefined || v === null || v === '') ? dflt : v;
}

class Wallet {
  constructor(opts = {}) {
    this.enabled = false;
    this.provider = 'metamask';
    this.chain = 'ethereum';
    this.address = '';
    if (opts) {
      if (opts.enabled !== undefined) this.enabled = !!opts.enabled;
      if (opts.provider) this.provider = String(opts.provider);
      if (opts.chain) this.chain = String(opts.chain);
      if (opts.address) this.address = String(opts.address);
    }
    this.enabled = this.enabled || env('WALLET_ENABLED', 'false') === 'true';
    if (!this.enabled) return;
    if (env('WALLET_PROVIDER')) this.provider = env('WALLET_PROVIDER');
    if (env('WALLET_CHAIN')) this.chain = env('WALLET_CHAIN');
    if (env('WALLET_ADDRESS')) this.address = env('WALLET_ADDRESS');
  }

  isReady() {
    return !!this.enabled;
  }

  status() {
    return {
      enabled: this.enabled,
      provider: this.provider,
      chain: this.chain,
      address: this.address,
    };
  }
}

function createWallet(opts) {
  return new Wallet(opts);
}

module.exports = { Wallet, createWallet };
