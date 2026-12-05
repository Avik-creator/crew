import { startScheduleClock } from "@crew/agent"
import { maintainComputers, onComputerStatus, setDeviceCanceller, setDeviceInvoker } from "@crew/computer"
import { seedCatalog } from "@crew/mcp"
import { serve } from "@hono/node-server"
import { WebSocketServer } from "ws"

import { app } from "./app"
import { publish } from "./lib/bus"
import { relay } from "./lib/relay"
import { runner } from "./lib/runner"
import { purgeDeleted } from "./routes/bots"
import { startBridges } from "./lib/telegram"

const port = Number(process.env.PORT ?? 8787)

await seedCatalog().catch((err) => console.error("Couldn't seed connectors:", err))
onComputerStatus((userId, status) => publish(userId, { type: "computer.status", status }))
setDeviceInvoker((deviceId, req) => relay.invoke(deviceId, req))
setDeviceCanceller((deviceId, runId) => relay.cancel(deviceId, runId))

runner.start()
startScheduleClock(runner)
void startBridges().catch((err) => console.error("Couldn't start chat bridges:", err))
// Keeps computer status honest and cycles long-running sandboxes
setInterval(() => void maintainComputers().catch((err) => console.error("Computer check failed:", err)), 10 * 60_000)
// Deleted bots and chats are removed for good once their undo time is up
setInterval(() => void purgeDeleted().catch((err) => console.error("Couldn't remove deleted items:", err)), 15_000)

serve({ fetch: app.fetch, port, websocket: { server: new WebSocketServer({ noServer: true }) } }, (info) => {
  console.log(`Crew server on http://localhost:${info.port}`)
})

// Turns running here end with a note instead of hanging until their claim lapses
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void runner
      .stop()
      .catch((err) => console.error("Couldn't stop turns cleanly:", err))
      .finally(() => process.exit(0))
  })
}

// A stray promise rejection (a tool, a connector, a socket) is logged, not
// fatal: every other turn keeps going. A thrown exception leaves the process in
// an unknown state, so running turns end with a note and the host restarts it.
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason)
})
let crashing = false
process.on("uncaughtException", (err) => {
  console.error("Uncaught exception:", err)
  if (crashing) return
  crashing = true
  const force = setTimeout(() => process.exit(1), 5_000)
  force.unref()
  void runner
    .stop()
    .catch(() => {})
    .finally(() => process.exit(1))
})
