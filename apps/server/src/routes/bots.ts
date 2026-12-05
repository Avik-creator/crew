import { createBot, ensureChief, setBotServers, setChiefDismissed } from "@crew/agent"
import { botServers, bots, db, mcpServers, runs, threadMembers, threads } from "@crew/db"
import { getScreenUpstream, releaseDisplay } from "@crew/computer"
import { botInputSchema, LIMITS } from "@crew/shared"
import { signToken } from "@crew/shared/node"
import { json } from "../lib/validate"
import { and, eq, inArray, isNull, lt, ne, or } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"

import { publish } from "../lib/bus"
import { badRequest, notFound, requireUser, type AppEnv } from "../lib/http"
import { runner } from "../lib/runner"
import { ownDevice } from "./devices"

export async function ownBot(userId: string, botId: string) {
  const [bot] = await db.select().from(bots).where(and(eq(bots.id, botId), eq(bots.userId, userId)))
  return bot ?? notFound("That bot")
}

// The bot's direct chat and its chats with other bots; groups aren't its own
async function ownThreadIds(botId: string) {
  const rows = await db
    .select({ id: threads.id })
    .from(threads)
    .innerJoin(threadMembers, eq(threadMembers.threadId, threads.id))
    .where(and(eq(threadMembers.botId, botId), ne(threads.kind, "group")))
  return rows.map((r) => r.id)
}

// Ends whatever the bot is doing, so an archived or deleted bot goes quiet now
async function stopRuns(botId: string) {
  const live = await db
    .select({ id: runs.id })
    .from(runs)
    .where(and(eq(runs.botId, botId), inArray(runs.status, ["queued", "running"])))
  await Promise.all(live.map((r) => runner.cancel(r.id).catch(() => {})))
}

// Deletes bots for good, with their own threads, and frees their screens
async function removeBots(gone: (typeof bots.$inferSelect)[]) {
  for (const bot of gone) {
    const own = await ownThreadIds(bot.id)
    await db.transaction(async (tx) => {
      if (own.length) await tx.delete(threads).where(inArray(threads.id, own))
      await tx.delete(bots).where(eq(bots.id, bot.id))
    })
    if (bot.runsOn === "cloud") void releaseDisplay(bot.userId, bot.displayNumber).catch(() => {})
  }
}

// Removes bots and chats whose undo time has run out
export async function purgeDeleted() {
  const now = new Date()
  const gone = await db.select().from(bots).where(lt(bots.purgeAt, now))
  await removeBots(gone)
  await db.delete(threads).where(lt(threads.purgeAt, now))
}

// Built-in connectors, plus custom ones this person added
async function usableServers(userId: string, serverIds: string[]) {
  const ids = [...new Set(serverIds)]
  if (!ids.length) return ids
  const found = await db
    .select({ id: mcpServers.id })
    .from(mcpServers)
    .where(and(inArray(mcpServers.id, ids), or(eq(mcpServers.isCustom, false), eq(mcpServers.addedByUserId, userId))))
  if (found.length !== ids.length) notFound("That connector")
  return ids
}

const createSchema = botInputSchema.extend({ serverIds: z.array(z.string()).optional().default([]) })
const updateSchema = botInputSchema.partial().extend({
  serverIds: z.array(z.string()).optional(),
  status: z.enum(["active", "paused"]).optional(),
})

export const botRoutes = new Hono<AppEnv>()
  .use(requireUser)
  .get("/", async (c) => {
    const user = c.get("user")
    const archived = c.req.query("archived") === "true"
    if (!archived) await ensureChief(user.id)
    const rows = await db
      .select()
      .from(bots)
      .where(and(eq(bots.userId, user.id), isNull(bots.purgeAt), archived ? eq(bots.status, "hidden") : ne(bots.status, "hidden")))
      .orderBy(bots.createdAt)
    // Only this person's bots' links, not everyone's
    const links = rows.length ? await db.select().from(botServers).where(inArray(botServers.botId, rows.map((b) => b.id))) : []
    const direct = await db
      .select({ threadId: threads.id, botId: threadMembers.botId })
      .from(threads)
      .innerJoin(threadMembers, eq(threadMembers.threadId, threads.id))
      .where(and(eq(threads.userId, user.id), eq(threads.kind, "direct")))
    return c.json(
      rows.map((b) => ({
        ...b,
        serverIds: links.filter((l) => l.botId === b.id).map((l) => l.serverId),
        directThreadId: direct.find((d) => d.botId === b.id)?.threadId ?? null,
      })),
    )
  })
  .post("/", json(createSchema), async (c) => {
    const user = c.get("user")
    const { serverIds, ...input } = c.req.valid("json")
    if (input.runsOn === "device" && !input.deviceId) badRequest("Pick which computer this bot works on.")
    if (input.deviceId) await ownDevice(user.id, input.deviceId)
    const servers = await usableServers(user.id, serverIds)
    const result = await createBot(user.id, { ...input, serverIds: servers })
    // Other windows and devices refresh their sidebar
    publish(user.id, { type: "team.updated" })
    return c.json({ ...result.bot, serverIds: servers, directThreadId: result.threadId }, 201)
  })
  // Brings back the chief after the person removed it
  .post("/chief", async (c) => {
    const user = c.get("user")
    await setChiefDismissed(user.id, false)
    const chief = await ensureChief(user.id)
    publish(user.id, { type: "team.updated" })
    return c.json({ id: chief?.id ?? null }, 201)
  })
  .patch("/:id", json(updateSchema), async (c) => {
    const user = c.get("user")
    const bot = await ownBot(user.id, c.req.param("id"))
    const { serverIds, ...input } = c.req.valid("json")
    if (input.deviceId) await ownDevice(user.id, input.deviceId)
    const servers = serverIds && (await usableServers(user.id, serverIds))
    const [updated] = await db.update(bots).set(input).where(eq(bots.id, bot.id)).returning()
    if (servers) await setBotServers(bot.id, servers)
    publish(user.id, { type: "team.updated" })
    return c.json(updated)
  })
  // Puts a bot away: it stops working and leaves the sidebar, and its chat and
  // notes stay for when it comes back
  .post("/:id/archive", async (c) => {
    const user = c.get("user")
    const bot = await ownBot(user.id, c.req.param("id"))
    if (bot.role === "chief") badRequest("The main assistant can be removed, not archived.")
    const own = await ownThreadIds(bot.id)
    await db.transaction(async (tx) => {
      await tx.update(bots).set({ status: "hidden" }).where(eq(bots.id, bot.id))
      if (own.length) await tx.update(threads).set({ archived: true }).where(inArray(threads.id, own))
    })
    await stopRuns(bot.id)
    publish(user.id, { type: "team.updated" })
    return c.body(null, 204)
  })
  .post("/:id/restore", async (c) => {
    const user = c.get("user")
    const bot = await ownBot(user.id, c.req.param("id"))
    const own = await ownThreadIds(bot.id)
    await db.transaction(async (tx) => {
      await tx.update(bots).set({ status: "active" }).where(eq(bots.id, bot.id))
      if (own.length) await tx.update(threads).set({ archived: false }).where(inArray(threads.id, own))
    })
    publish(user.id, { type: "team.updated" })
    return c.json({ id: bot.id, directThreadId: own[0] ?? null })
  })
  // Gone at once, removed for good a minute later (purgeDeleted), so the
  // delete can be undone. The main assistant comes back by itself, so it goes now.
  .delete("/:id", async (c) => {
    const user = c.get("user")
    const bot = await ownBot(user.id, c.req.param("id"))
    await stopRuns(bot.id)
    // The bot's own threads go with it; groups keep their history without it
    const own = await ownThreadIds(bot.id)
    if (bot.role === "chief") {
      await removeBots([bot])
      await setChiefDismissed(user.id, true)
    } else {
      const purgeAt = new Date(Date.now() + LIMITS.undoDeleteMs)
      await db.transaction(async (tx) => {
        if (own.length) await tx.update(threads).set({ purgeAt }).where(inArray(threads.id, own))
        await tx.update(bots).set({ purgeAt }).where(eq(bots.id, bot.id))
      })
    }
    for (const id of own) publish(user.id, { type: "thread.removed", threadId: id })
    publish(user.id, { type: "team.updated" })
    return c.body(null, 204)
  })
  .post("/:id/undelete", async (c) => {
    const user = c.get("user")
    const bot = await ownBot(user.id, c.req.param("id"))
    if (!bot.purgeAt) return c.json({ id: bot.id, directThreadId: null })
    const own = await ownThreadIds(bot.id)
    await db.transaction(async (tx) => {
      await tx.update(bots).set({ purgeAt: null }).where(eq(bots.id, bot.id))
      if (own.length) await tx.update(threads).set({ purgeAt: null }).where(inArray(threads.id, own))
    })
    for (const id of own) publish(user.id, { type: "thread.updated", threadId: id })
    publish(user.id, { type: "team.updated" })
    return c.json({ id: bot.id, directThreadId: own[0] ?? null })
  })
  // A one-minute ticket for the live screen socket, plus the VNC password
  .post("/:id/screen-ticket", async (c) => {
    const user = c.get("user")
    const bot = await ownBot(user.id, c.req.param("id"))
    if (bot.runsOn !== "cloud") badRequest(`${bot.name} works on your Mac, not the cloud computer.`)
    const { password } = await getScreenUpstream(user.id, bot.displayNumber)
    const ticket = signToken({ uid: user.id, display: bot.displayNumber }, 60)
    return c.json({ path: `/screen?ticket=${encodeURIComponent(ticket)}`, password })
  })
