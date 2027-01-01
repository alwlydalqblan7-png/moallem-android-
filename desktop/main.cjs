const { app, BrowserWindow, shell } = require("electron");
const path = require("node:path");

const trial = require("../package.json").moallemTrial === true;
const primary = require("../package.json").moallemPrimary === true;
const profile = primary ? "MoallemExportTrial2027" : trial ? "MoallemReviewTrial2027" : "MoallemDesktop";
app.setName(profile);
app.setPath("userData", path.join(app.getPath("appData"), profile));
if (primary) app.setAppUserModelId("com.taifdigital.moallem.desktop.exporttrial27");
else if (trial) app.setAppUserModelId("com.taifdigital.moallem.desktop.reviewtrial27");

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 980,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#f4f7fb",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once("ready-to-show", () => window.show());
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url === "about:blank" || url.startsWith("blob:")) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true,
          webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
        },
      };
    }
    if (url.startsWith("https://") || url.startsWith("http://")) shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith("file://")) return;
    event.preventDefault();
    if (url.startsWith("https://") || url.startsWith("http://")) shell.openExternal(url);
  });

  window.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
