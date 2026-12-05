import { app, Menu, shell, type BrowserWindow, type MenuItemConstructorOptions } from "electron"

// Things the menu asks the app to do; the window decides how
export type MenuCommand = "new-bot" | "new-group" | "search"

// The macOS menu bar. Navigation reuses crew:navigate; actions go over crew:menu.
export function setAppMenu({ getWindow, createWindow, checkForUpdates }: { getWindow: () => BrowserWindow | null; createWindow: () => void; checkForUpdates: () => void }) {
  const target = () => {
    const win = getWindow()
    if (!win) createWindow()
    else {
      win.show()
      win.focus()
    }
    return getWindow()
  }
  // A window that's just opening isn't listening yet; wait for it
  const send = (channel: string, value: string) => {
    const win = target()
    if (!win) return
    if (win.webContents.isLoading()) win.webContents.once("did-finish-load", () => win.webContents.send(channel, value))
    else win.webContents.send(channel, value)
  }
  const go = (path: string) => () => send("crew:navigate", path)
  const run = (command: MenuCommand) => () => send("crew:menu", command)
  const dev = !app.isPackaged

  const template: MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: "about" },
        { label: "Check for Updates…", click: checkForUpdates, enabled: app.isPackaged },
        { type: "separator" },
        { label: "Settings…", accelerator: "CommandOrControl+,", click: go("/settings") },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "File",
      submenu: [
        { label: "New Bot…", accelerator: "CommandOrControl+N", click: run("new-bot") },
        { label: "New Group…", accelerator: "CommandOrControl+Shift+N", click: run("new-group") },
        { type: "separator" },
        { role: "close" },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        // The page already handles ⌘K itself; the menu only shows it
        { label: "Search…", accelerator: "CommandOrControl+K", registerAccelerator: false, click: run("search") },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        ...(dev ? ([{ type: "separator" }, { role: "reload" }, { role: "toggleDevTools" }] as MenuItemConstructorOptions[]) : []),
      ],
    },
    {
      label: "Go",
      submenu: [
        { label: "Home", accelerator: "CommandOrControl+Shift+H", click: go("/") },
        { label: "Inbox", accelerator: "CommandOrControl+1", click: go("/inbox") },
        { label: "Connections", accelerator: "CommandOrControl+2", click: go("/connections") },
        { label: "Schedules", accelerator: "CommandOrControl+3", click: go("/schedules") },
        { label: "Memory", accelerator: "CommandOrControl+4", click: go("/memory") },
        { label: "Archived", click: go("/archived") },
      ],
    },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [{ label: "Crew on GitHub", click: () => void shell.openExternal("https://github.com/Avik-creator/crew") }],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
