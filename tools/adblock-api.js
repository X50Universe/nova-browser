'use strict';

/** Xem API cua @cliqz/adblocker-electron de dung dung chu ky. */

const path = require('node:path');
const { ElectronBlocker } = require(path.join(__dirname, '..', 'node_modules', '@cliqz', 'adblocker-electron'));

const ms = Object.getOwnPropertyNames(ElectronBlocker).filter((n) => typeof ElectronBlocker[n] === 'function');
console.log('static:', ms.join(', '));
for (const name of ['fromPrebuiltAdsAndTracking', 'fromLists', 'fromPrebuiltFull']) {
  if (ElectronBlocker[name]) {
    console.log('\n--- ' + name + ' ---');
    console.log(String(ElectronBlocker[name]).slice(0, 260));
  }
}
console.log('\n--- enableBlockingInSession ---');
console.log(String(ElectronBlocker.prototype.enableBlockingInSession).slice(0, 400));
console.log('\n--- prototype ---');
console.log(Object.getOwnPropertyNames(ElectronBlocker.prototype).join(', '));