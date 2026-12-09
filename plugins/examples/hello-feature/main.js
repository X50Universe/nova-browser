'use strict';

/** Plugin mau Nova (type=feature). */
function activate(api) {
  if (api && api.log) api.log('hello-feature activated');
}

function deactivate() {}

module.exports = { activate, deactivate };
