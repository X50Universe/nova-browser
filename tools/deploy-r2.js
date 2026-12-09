'use strict';

/**
 * Deploy cac artifact tu dist/ len Cloudflare R2 (S3-compatible API).
 *
 * Canh bao: can 4 bien moi truong de thuc hien upload:
 *   R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
 *
 * Chay: npm run deploy:r2
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');

function env(name, dflt) {
  const v = process.env[name];
  return (v === undefined || v === null || v === '') ? dflt : v;
}

function hmac(key, msg) {
  return crypto.createHmac('sha256').update(key).update(msg).digest('hex');
}

function sha256Hex(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

async function putObject({ accountId, bucket, accessKey, secret, key, file }) {
  const host = accountId + '.r2.cloudflarestorage.com';
  const region = 'auto';
  const service = 's3';
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = 'UNSIGNED-PAYLOAD';
  const canonicalHeaders =
    'content-type:application/octet-stream\n' +
    'host:' + host + '\n' +
    'x-amz-content-sha256:' + payloadHash + '\n' +
    'x-amz-date:' + amzDate + '\n';
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';
  const encodedKey = '/' + encodeURIComponent(bucket) + '/' + encodeURIComponent(key);
  const canonicalRequest =
    'PUT\n' + encodedKey + '\n' +
    'content-type:application/octet-stream\n' +
    'host:' + host + '\n' +
    'x-amz-content-sha256:' + payloadHash + '\n' +
    'x-amz-date:' + amzDate + '\n' +
    '\n' +
    payloadHash + '\n';
  const credential = accessKey + '/' + dateStamp + '/' + region + '/' + service + '/aws4_request';
  const stringToSign = 'AWS4-HMAC-SHA256\n' + amzDate + '\n' + dateStamp + '/' + region + '/' + service + '/aws4_request\n' + sha256Hex(canonicalRequest);
  const kDate = hmac('AWS4' + secret, dateStamp + '/' + region + '/' + service + '/aws4_request');
  const kSigning = hmac(kDate, stringToSign);
  const signature = hmac(kSigning, stringToSign);
  const authorization = 'AWS4-HMAC-SHA256 Credential=' + credential + ',SignedHeaders=' + signedHeaders + ',Signature=' + signature;
  const body = fs.readFileSync(file);
  const res = await fetch('https://' + host + encodedKey, {
    method: 'PUT',
    headers: {
      'Authorization': authorization,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(body.length),
    },
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error('R2 PUT that bai: HTTP ' + res.status + ' ' + text);
  }
}

function pickArtifacts() {
  if (!fs.existsSync(dist)) return [];
  const out = [];
  for (const name of fs.readdirSync(dist)) {
    const full = path.join(dist, name);
    if (!fs.statSync(full).isFile()) continue;
    if (!/\.(exe|blockmap|yml|appx|msi)$/.test(name)) continue;
    out.push({ name, file: full });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

async function main() {
  const accountId = env('R2_ACCOUNT_ID', '');
  const bucket = env('R2_BUCKET', '');
  const accessKey = env('R2_ACCESS_KEY_ID', '');
  const secret = env('R2_SECRET_ACCESS_KEY', '');
  if (!accountId || !bucket || !accessKey || !secret) {
    console.log('THIEU CACS BIEN MÔI TRUONG DE THUC HIEN UPLOAD LEN R2.');
    console.log('Can dat: R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY');
    process.exit(1);
  }
  const version = env('NOVA_VERSION', '1.0.0');
  const artifacts = pickArtifacts();
  if (!artifacts.length) {
    console.log('KHONG TIM THAY ARTIFACT NAO TRONG dist/.');
    process.exit(1);
  }
  for (const a of artifacts) {
    const key = 'nova-browser/releases/' + version + '/' + a.name;
    await putObject({ accountId, bucket, accessKey, secret, key, file: a.file });
    console.log('DA UPLOAD: ' + key + ' (' + Math.round(a.file.length / 1024 / 1024) + ' MB)');
  }
  console.log('XONG. Public URL mau: https://' + accountId + '.r2.dev/' + bucket);
}

main().catch((err) => {
  console.log('LOI: ' + (err && err.message ? err.message : err));
  process.exit(1);
});
