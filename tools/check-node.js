const { app } = require("electron");
app.whenReady().then(() => {
  let sqlite = "KHONG CO";
  try { require("node:sqlite"); sqlite = "CO"; } catch (e) { sqlite = "THIEU: " + e.message; }
  console.log("NODE=" + process.versions.node + " ELECTRON=" + process.versions.electron + " SQLITE=" + sqlite);
  app.quit();
});
