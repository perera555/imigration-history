// Immigration History desktop app (Windows, Mac, Linux): opens the live app in its own window.
// Everything is saved in the app's one central database, exactly as on the website; nothing is stored here
// except the sign-in cookie and the offline copies the website itself keeps.
const { app, BrowserWindow, Menu, shell } = require("electron");

const APP_URL = process.env.IMMIGRATION_HISTORY_URL || "https://imigration-history.vercel.app";
const APP_ORIGIN = new URL(APP_URL).origin;
// Sites the app itself opens in its window (sign-in, payments); anything else opens in the normal browser.
const IN_APP = [APP_ORIGIN, "https://buy.paddle.com", "https://sandbox-buy.paddle.com"];

const isInApp = (url) => {
  try {
    const origin = new URL(url).origin;
    return IN_APP.includes(origin);
  } catch {
    return false;
  }
};

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 380,
    minHeight: 560,
    title: "Immigration History",
    backgroundColor: "#ffffff",
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true },
  });
  win.once("ready-to-show", () => win.show());

  // Links to other sites (and target=_blank links) open in the user's normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isInApp(url)) return { action: "allow" };
    shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!isInApp(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // No internet: show a friendly page with a retry button instead of a blank window.
  win.webContents.on("did-fail-load", (_e, code, _desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3 = navigation replaced by another one
    const html = `<!doctype html><meta charset="utf-8"><title>Immigration History</title>
      <body style="font-family:system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#f6f8fb;color:#0f172a">
      <div style="text-align:center;max-width:420px;padding:24px">
        <h1 style="font-size:22px;margin:0 0 8px">Can't reach Immigration History</h1>
        <p style="color:#475569;margin:0 0 20px">Check your internet connection, then try again.</p>
        <button onclick="location.href='${APP_URL}'" style="font:600 16px system-ui;padding:12px 22px;border:0;border-radius:10px;background:#2563eb;color:#fff;cursor:pointer">Try again</button>
      </div></body>`;
    win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  });

  win.loadURL(APP_URL);
}

// One copy of the app at a time: opening it again brings the existing window forward.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(() => {
    // Small menu: standard edit shortcuts (copy / paste), reload and zoom.
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
        { role: "editMenu" },
        {
          label: "View",
          submenu: [{ role: "reload" }, { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }],
        },
        { role: "windowMenu" },
      ]),
    );
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
