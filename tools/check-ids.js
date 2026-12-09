const fs = require("fs");
const html = fs.readFileSync("renderer/index.html", "utf8");
const js = fs.readFileSync("renderer/app.js", "utf8");
const htmlIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
const used = new Set([...js.matchAll(/\$\('#([a-zA-Z0-9_-]+)'\)/g)].map(m => m[1]));
const missing = [...used].filter(id => !htmlIds.has(id));
console.log("id dung trong app.js:", used.size);
console.log("THIEU trong index.html:", missing.length ? missing.join(", ") : "khong co");
const unused = [...htmlIds].filter(id => !used.has(id) && !html.includes(`'${id}'`) && !html.includes(`"${id}"`));
