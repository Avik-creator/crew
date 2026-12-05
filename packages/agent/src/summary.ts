import { bots, db, messages, threads } from "@crew/db"
import { LIMITS } from "@crew/shared"
import { generateText } from "ai"
import { and, asc, count, eq, gt, inArray, isNull } from "drizzle-orm"

import { languageModel, ROUTER_MODEL } from "./model"

// A turn reads the newest messages word for word. Older ones aren't dropped:
// they're folded into the chat's summary, which the turn reads first.
// Recent exchanges stay verbatim, and a summary is only applied if nothing
// moved underneath it.

const MAX_SUMMARY_CHARS = 6_000
const MAX_LINE_CHARS = 1_200
const busy = new Set<string>()

type AnyPart = { type: string; text?: string; toolName?: string; input?: unknown }

const after = (threadId: string, through: Date | null) =>
  through ? and(eq(messages.threadId, threadId), gt(messages.createdAt, through)) : eq(messages.threadId, threadId)

// Folds messages that have fallen out of the turn's window into the summary,
// once enough have piled up. Safe to call after every turn; never throws.
export async function summarizeThread(threadId: string): Promise<void> {
  if (busy.has(threadId)) return
  busy.add(threadId)
  try {
    const [thread] = await db
      .select({ summary: threads.summary, through: threads.summaryThrough })
      .from(threads)
      .where(eq(threads.id, threadId))
    if (!thread) return
    const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(messages).where(after(threadId, thread.through))
    const outside = n - LIMITS.historyMessages
    if (outside < LIMITS.summaryBatch) return

    const rows = await db
      .select()
      .from(messages)
      .where(after(threadId, thread.through))
      .orderBy(asc(messages.createdAt))
      .limit(Math.min(outside, 200))
    if (!rows.length) return
    const botIds = [...new Set(rows.filter((m) => m.authorType === "bot" && m.authorId).map((m) => m.authorId!))]
    const names = new Map(
      (botIds.length ? await db.select({ id: bots.id, name: bots.name }).from(bots).where(inArray(bots.id, botIds)) : []).map((b) => [b.id, b.name]),
    )
    const transcript = rows
      .map((m) => {
        const who = m.authorType === "user" ? "Person" : m.authorType === "bot" ? (names.get(m.authorId ?? "") ?? "A bot") : "Note"
        const bits: string[] = []
        for (const p of m.parts as AnyPart[]) {
          if (p.type === "text" && p.text) bits.push(p.text)
          else if (p.type.startsWith("tool-") || p.type === "dynamic-tool") bits.push(`(used ${p.type === "dynamic-tool" ? p.toolName : p.type.slice(5)})`)
        }
        const line = bits.join(" ").replace(/\s+/g, " ").trim()
        return line ? `${who}: ${line.slice(0, MAX_LINE_CHARS)}` : null
      })
      .filter(Boolean)
      .join("\n")

    const { text } = await generateText({
      model: languageModel(ROUTER_MODEL()),
      maxRetries: 2,
      system:
        "You keep the running summary of a chat between a person and their AI bots. Rewrite the summary so it also covers the new messages. " +
        "Keep what later work depends on: the person's requests and preferences, decisions, facts and numbers, names, links, files, what each bot did and what is still open. " +
        "Drop small talk. Write plain prose or short bullet lines, past tense, under 400 words. Output only the summary.",
      prompt: `Summary so far:\n${thread.summary || "(none)"}\n\nNew messages, oldest first:\n${transcript || "(nothing but tool use)"}`,
    })
    const summary = text.trim().slice(0, MAX_SUMMARY_CHARS)
    if (!summary) return
    const last = rows[rows.length - 1]!.createdAt
    // Only if no one cleared or folded the chat meanwhile
    await db
      .update(threads)
      .set({ summary, summaryThrough: last })
      .where(and(eq(threads.id, threadId), thread.through ? eq(threads.summaryThrough, thread.through) : isNull(threads.summaryThrough)))
  } catch (err) {
    console.error("Couldn't summarize a chat:", err)
  } finally {
    busy.delete(threadId)
  }
}

