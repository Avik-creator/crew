import { ArrowDown, Ellipsis, Users } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useStickToBottom } from "use-stick-to-bottom"
import { toast } from "sonner"

import { BotMessagesDivider } from "@/components/activity"
import { AvatarStack, BotAvatar, GroupAvatar } from "@/components/bot-avatar"
import { Composer, type ComposerSend } from "@/components/composer"
import { TakeoverCard } from "@/components/inbox-cards"
import { Message, type ChatLayout } from "@/components/message"
import { ChiefAvatar } from "@/components/sidebar"
import { ScreenPanel } from "@/components/screen-panel"
import { Button } from "@/components/ui/button"
import { Menu, MenuContent, MenuTrigger } from "@/components/ui/menu"
import { ActionItems, useThreadActions } from "@/lib/thread-actions"
import { EmptyState, Tip } from "@/components/ui/misc"
import { api } from "@/lib/api"
import { liveRuns, useLiveRuns } from "@/lib/live"
import { editNewestMessages, keys, queryClient, useAction, useApprovals, useBots, useMe, useMessages, useTakeovers, useThreads } from "@/lib/queries"
import { useLiveMessage } from "@/lib/run-stream"
import type { ActiveRun, Bot, StoredMessage, Thread } from "@/lib/types"
import { cn, errorMessage, startsStretch } from "@/lib/utils"

function LiveReply({ run, bot, layout, onMessageId }: { run: ActiveRun; bot: Bot | undefined; layout: ChatLayout; onMessageId: (id: string | null) => void }) {
  const message = useLiveMessage(run.runId)
  const approvals = useApprovals()
  useEffect(() => onMessageId(message?.id ?? null), [message?.id, onMessageId])
  return (
    <Message
      id={message?.id ?? run.runId}
      author={{ kind: "bot", bot }}
      parts={message?.parts ?? []}
      streaming
      layout={layout}
      approvals={approvals.data}
    />
  )
}

const CHIEF_STARTERS = [
  "Set up a bot that keeps my inbox at zero",
  "Build a small team that researches competitors and writes me a weekly brief",
  "Which bots would help with my job? Ask me a few questions first",
]

// The main assistant's empty chat: what it does, and a few ways to start
function ChiefIntro({ bot, onPick }: { bot: Bot; onPick: (text: string) => void }) {
  return (
    <>
      <span className="inline-flex">
        <ChiefAvatar bot={bot} size="xl" />
      </span>
      <h2 className="mt-4 text-[17px] font-semibold tracking-[-0.01em]">{bot.name}</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-muted">
        Tell me what you need help with. I'll set up the right bots, put them in groups, and get them working.
      </p>
      <div className="mt-6 flex flex-col gap-1.5">
        {CHIEF_STARTERS.map((s) => (
          <button
            key={s}
            onClick={() => onPick(s)}
            className="rounded-xl bg-card px-3.5 py-2.5 text-left text-[13px] text-fg transition-[background-color,transform] duration-[120ms] hover:bg-raised active:scale-[0.98] active:duration-[50ms] motion-reduce:active:scale-100"
          >
            {s}
          </button>
        ))}
      </div>
    </>
  )
}

function ThreadHeader({
  thread,
  bots,
  title,
  working,
  onScreen,
  screenOpen,
}: {
  thread: Thread
  bots: Bot[]
  title: string
  working: boolean
  onScreen: () => void
  screenOpen: boolean
}) {
  const bot = thread.kind === "direct" ? bots[0] : undefined
  const actions = useThreadActions(thread, bot)

  const floating =
    "bg-menu text-fg/80 shadow-float transition-[background-color,color,transform] duration-[120ms] hover:text-fg active:scale-[0.98] active:duration-[50ms] motion-reduce:active:scale-100"

  // Floats over the transcript with no band behind it: the transcript fades out
  // under it instead. The name is a pill that opens the bot panel, and the
  // window drags from the strip around it.
  return (
    <header className="drag absolute inset-x-0 top-0 z-10 grid grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-2 px-4 py-3">
      <span />
      <Tip label={screenOpen ? "Hide details" : bots.length ? "Screen and routines" : title}>
        <button
          onClick={onScreen}
          className={cn("no-drag flex h-9 min-w-0 items-center gap-2 rounded-full ps-1.5 pe-3.5", floating, screenOpen && "text-fg ring-1 ring-line-strong")}
          aria-expanded={screenOpen}
        >
          {bot ? (
            bot.role === "chief" ? <ChiefAvatar bot={bot} working={working} /> : <BotAvatar bot={bot} size="sm" working={working} className="size-6" />
          ) : thread.kind === "group" ? <GroupAvatar bots={bots} size="sm" /> : <AvatarStack bots={bots} size="xs" />}
          <span className="truncate text-[14px] font-medium text-fg">{title}</span>
          {working ? <span className="size-1.5 shrink-0 rounded-full bg-working animate-pulse-soft" aria-label="Working" /> : null}
          {bot?.status === "paused" ? <span className="shrink-0 text-[12px] text-faint">Paused</span> : null}
        </button>
      </Tip>
      <div className="flex items-center justify-end gap-1.5">
        <Menu>
          <MenuTrigger asChild>
            <button className={cn("no-drag grid size-9 place-items-center rounded-full", floating)} aria-label="More">
              <Ellipsis className="size-4" strokeWidth={1.9} />
            </button>
          </MenuTrigger>
          <MenuContent>
            <ActionItems actions={actions} via="menu" />
          </MenuContent>
        </Menu>
      </div>
    </header>
  )
}

export function ChatRoute({ threadId }: { threadId: string }) {
  const me = useMe()
  const threads = useThreads()
  const bots = useBots()
  const messages = useMessages(threadId)
  const approvals = useApprovals()
  const takeovers = useTakeovers()
  const live = useLiveRuns(threadId)
  // The bot panel stays open or closed per conversation, like Rakazo's right panel
  const panelKey = `crew:panel:${threadId}`
  const [screen, setScreenState] = useState<{ open: boolean; botId?: string; control?: boolean }>(() => {
    try {
      return { open: localStorage.getItem(panelKey) === "1" }
    } catch {
      return { open: false }
    }
  })
  const setScreen = (next: typeof screen | ((s: typeof screen) => typeof screen)) =>
    setScreenState((s) => {
      const value = typeof next === "function" ? next(s) : next
      try {
        localStorage.setItem(panelKey, value.open ? "1" : "0")
      } catch {
        // private storage: the choice just isn't remembered
      }
      return value
    })
  const [liveIds, setLiveIds] = useState<Record<string, string | null>>({})
  // Messages that arrive while the chat is open rise in; the ones it opened
  // with, and a saved copy taking over from a draft or a live reply, don't
  const entering = useRef<Map<string, boolean> | null>(null)
  if (!entering.current && messages.data) entering.current = new Map(messages.data.map((m) => [m.id, false]))
  const enters = (id: string) => {
    const seen = entering.current
    if (!seen) return false
    if (!seen.has(id)) seen.set(id, true)
    return seen.get(id)!
  }
  const settle = (id: string) => entering.current?.set(id, false)
  // The transcript mounts once its messages are in, so its first size is the
  // whole chat and the jump to the bottom is instant
  const { scrollRef, contentRef, isAtBottom, scrollToBottom } = useStickToBottom({ resize: "smooth", initial: "instant" })
  // The message row at the top of the view while older ones load, and where it was
  const anchor = useRef<{ id: string; top: number } | null>(null)
  // Before the first paint, so the chat never shows its top on the way down
  const opened = useRef(false)
  useLayoutEffect(() => {
    const scroller = scrollRef.current
    if (opened.current || messages.isPending || !scroller) return
    opened.current = true
    scroller.scrollTop = scroller.scrollHeight
    // The list of chats may arrive after the messages, and the scroller with it
  }, [messages.isPending, scrollRef, threads.data])

  const thread = threads.data?.find((t) => t.id === threadId)
  const byId = useMemo(() => new Map((bots.data ?? []).map((b) => [b.id, b])), [bots.data])
  const members = (thread?.botIds ?? []).map((id) => byId.get(id)).filter(Boolean) as Bot[]
  const layout: ChatLayout = thread?.kind === "direct" ? "direct" : thread?.kind === "group" ? "group" : "bot"
  const title = thread?.kind === "direct" ? (members[0]?.name ?? "Chat") : thread?.kind === "group" ? (thread.name ?? "Group") : members.map((m) => m.name).join(" ↔ ")
  const pendingTakeovers = (takeovers.data ?? []).filter((t) => t.threadId === threadId)
  // Anyone on the team can be @mentioned; a bot that isn't here gets a message from the one who answers
  const mentionable = (bots.data ?? []).filter((b) => b.status !== "hidden" && !(thread?.kind === "direct" && b.id === members[0]?.id))

  // Mark as read when opened and when new messages arrive while open
  useEffect(() => {
    if (!thread?.unread) return
    void api(`/threads/${threadId}/read`, { method: "POST" }).then(() => queryClient.invalidateQueries({ queryKey: keys.threads }))
  }, [threadId, thread?.unread, messages.data?.length])

  // Pick up turns that were already running when the thread opened
  useEffect(() => {
    for (const r of thread?.activeRuns ?? []) liveRuns.add(threadId, r)
  }, [threadId, thread?.activeRuns])

  const send = useAction((msg: ComposerSend) =>
    api<{ message: StoredMessage; runs: ActiveRun[]; routedReason: string | null }>(`/threads/${threadId}/messages`, { body: msg }),
  )

  // Your message shows the moment you send it; the saved copy replaces it
  const onSend = async (msg: ComposerSend) => {
    const draft: StoredMessage = {
      id: `draft-${crypto.randomUUID()}`,
      threadId,
      role: "user",
      authorType: "user",
      authorId: me.data?.user.id ?? null,
      parts: [
        { type: "text", text: msg.text },
        ...msg.images.map((img) => ({ type: "file" as const, mediaType: img.mediaType, url: `data:${img.mediaType};base64,${img.base64}` })),
      ],
      metadata: { mentionBotIds: msg.mentionBotIds },
      createdAt: new Date().toISOString(),
    }
    // A refetch already in flight would land without the draft and blink it away
    await queryClient.cancelQueries({ queryKey: keys.messages(threadId) })
    editNewestMessages(threadId, (list) => [...list, draft])
    void scrollToBottom()
    try {
      const res = await send.mutateAsync(msg)
      settle(res.message.id)
      editNewestMessages(threadId, (old) => {
        const list = old.filter((m) => m.id !== draft.id)
        return list.some((m) => m.id === res.message.id) ? list : [...list, res.message]
      })
      for (const r of res.runs) liveRuns.add(threadId, r)
      if (!res.runs.length) toast("Nobody's available to answer. Resume a paused bot or add one to the group.")
    } catch (err) {
      editNewestMessages(threadId, (list) => list.filter((m) => m.id !== draft.id))
      toast.error(errorMessage(err))
    }
  }

  // Older messages go in above without moving what you're reading
  const loadEarlier = () => {
    const scroller = scrollRef.current
    if (!scroller) return
    const top = scroller.getBoundingClientRect().top
    const row = [...scroller.querySelectorAll<HTMLElement>("[data-message-id]")].find((r) => r.getBoundingClientRect().bottom > top)
    anchor.current = row ? { id: row.dataset.messageId ?? "", top: row.getBoundingClientRect().top } : null
    void messages.fetchNextPage()
  }
  useLayoutEffect(() => {
    const was = anchor.current
    const scroller = scrollRef.current
    if (!was || !scroller || messages.isFetchingNextPage) return
    anchor.current = null
    const row = scroller.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(was.id)}"]`)
    if (row) scroller.scrollTop += row.getBoundingClientRect().top - was.top
  }, [messages.data, messages.isFetchingNextPage, scrollRef])

  const stop = async () => {
    await Promise.all(live.map((r) => api(`/runs/${r.runId}/cancel`, { method: "POST" }).catch(() => {})))
    for (const r of live) liveRuns.remove(threadId, r.runId)
  }

  if (!thread) {
    return threads.isLoading ? null : <EmptyState icon={<Users />} title="Conversation not found" body="It may have been deleted." />
  }

  const stored = messages.data ?? []
  // A finished run leaves its id in liveIds. Only a run still on screen should hide the saved row.
  const liveMessageIds = new Set(live.flatMap((r) => {
    const id = liveIds[r.runId]
    return id ? [id] : []
  }))
  const shown = stored.filter((m) => !liveMessageIds.has(m.id))
  const relayedOf = (m: StoredMessage | undefined) => (m?.metadata as { via?: string } | null)?.via === "bot_message"
  // Until the messages are in, the chat shows nothing rather than looking new
  const empty = !messages.isPending && !messages.isError && !shown.length && !live.length

  return (
    <div className="flex h-full min-w-0 flex-1">
      <div className="relative flex min-w-0 flex-1 flex-col">
        <ThreadHeader
          thread={thread}
          bots={members}
          title={title}
          working={live.length > 0}
          screenOpen={screen.open}
          onScreen={() => setScreen((s) => ({ open: !s.open, botId: s.botId }))}
        />
        <div className="relative min-h-0 flex-1">
          <div
            ref={scrollRef}
            className="h-full overflow-y-auto [overflow-anchor:none] [mask-image:linear-gradient(to_bottom,transparent_0,black_60px)]"
          >
            {messages.isPending ? null : messages.isError && !shown.length ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-[13px] text-muted">
                Couldn't load this conversation.
                <Button variant="outline" size="sm" onClick={() => void messages.refetch()}>
                  Try again
                </Button>
              </div>
            ) : (
              <div ref={contentRef} className={cn("pb-12 animate-fade-in", empty && "h-full")}>
                {empty ? (
                  <div className="flex h-full items-center justify-center px-6">
                    <div className="max-w-sm text-center">
                      {thread.kind === "direct" && members[0]?.role === "chief" ? (
                        <ChiefIntro bot={members[0]} onPick={(text) => void onSend({ text, mentionBotIds: [], images: [] })} />
                      ) : thread.kind === "direct" && members[0] ? (
                        <>
                          <BotAvatar bot={members[0]} size="xl" className="mx-auto" />
                          <h2 className="mt-4 text-[17px] font-semibold tracking-[-0.01em]">{members[0].name}</h2>
                          <p className="mt-1 text-[13px] text-muted">{members[0].job}</p>
                          <p className="mt-5 text-[13px] leading-relaxed text-faint">
                            Ask for something. It works on its own screen, uses the apps you connected, and can bring in a teammate when you type @.
                          </p>
                        </>
                      ) : (
                        <>
                          <span className="inline-flex justify-center">
                            {thread.kind === "group" ? <GroupAvatar bots={members} size="lg" className="size-16" /> : <AvatarStack bots={members} max={6} size="md" />}
                          </span>
                          <h2 className="mt-4 text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
                          <p className="mt-1 text-[13px] text-muted">
                            {thread.kind === "group" ? "Write to the group and the right bot answers. Type @ to pick one." : "These two haven't messaged each other yet."}
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="px-[max(1.5rem,calc((100%-60rem)/2))] pt-16">
                    {messages.hasNextPage ? (
                      <div className="flex justify-center pb-2">
                        <Button variant="ghost" size="sm" loading={messages.isFetchingNextPage} onClick={loadEarlier}>
                          Load earlier messages
                        </Button>
                      </div>
                    ) : null}
                    {shown.map((m, i) => {
                      const prev = shown[i - 1]
                      const relayed = relayedOf(m)
                      const gap = prev ? new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() : Infinity
                      const grouped =
                        !!prev && prev.authorType === m.authorType && prev.authorId === m.authorId && m.authorType !== "system" &&
                        relayedOf(prev) === relayed && gap < 5 * 60_000
                      // Answers relayed from other bots are for the bot that asked, which
                      // sums them up. The person sees one line naming who replied.
                      if (relayed && layout !== "bot") {
                        if (relayedOf(prev)) return null
                        const run: StoredMessage[] = []
                        for (let j = i; j < shown.length && relayedOf(shown[j]); j++) run.push(shown[j]!)
                        const authors = [...new Set(run.map((r) => r.authorId ?? ""))].map((id) => byId.get(id))
                        return <BotMessagesDivider key={m.id} authors={authors} />
                      }
                      const author =
                        m.authorType === "user"
                          ? ({ kind: "user", name: "You" } as const)
                          : m.authorType === "bot"
                            ? ({ kind: "bot", bot: byId.get(m.authorId ?? "") } as const)
                            : ({ kind: "system" } as const)
                      return (
                        <div key={m.id} data-message-id={m.id} className={cn(enters(m.id) && "animate-msg-in")}>
                          <Message
                            id={m.id}
                            author={author}
                            parts={m.parts}
                            metadata={m.metadata}
                            createdAt={m.createdAt}
                            layout={layout}
                            grouped={grouped}
                            showStamp={startsStretch(m.createdAt, prev?.createdAt)}
                            addressedTo={layout === "bot" || relayed ? byId.get(m.addressedToBotId ?? "") : undefined}
                            approvals={approvals.data}
                          />
                        </div>
                      )
                    })}
                    {send.isPending && !live.length ? (
                      // Typing dots while the bot is being started, so the wait starts right away
                      <Message id="pending" author={{ kind: "bot", bot: thread.kind === "direct" ? members[0] : undefined }} parts={[]} streaming layout="direct" />
                    ) : null}
                    {live.map((r) => (
                      <div key={r.runId} className="animate-msg-in">
                      <LiveReply
                        key={r.runId}
                        run={r}
                        bot={byId.get(r.botId)}
                        layout={layout}
                        onMessageId={(id) => (id && settle(id), setLiveIds((s) => (s[r.runId] === id ? s : { ...s, [r.runId]: id })))}
                      />
                      </div>
                    ))}
                    {pendingTakeovers.map((t) => (
                      <div key={t.id} className="pt-2">
                        <TakeoverCard takeover={t} onOpenScreen={() => setScreen({ open: true, botId: t.botId, control: true })} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          {!isAtBottom ? (
            <button
              onClick={() => void scrollToBottom()}
              className="absolute bottom-11 left-1/2 grid size-9 -translate-x-1/2 place-items-center rounded-full bg-menu text-fg/80 shadow-float transition-colors duration-[120ms] hover:text-fg animate-fade-in"
              aria-label="Jump to latest"
            >
              <ArrowDown className="size-4" />
            </button>
          ) : null}
        </div>
        {thread.kind !== "bot" ? (
          // Overlaps the transcript a little, so messages scroll under its rounded top
          <div className="relative z-10 -mt-7 px-[max(1.5rem,calc((100%-60rem)/2))]">
            <Composer
              mentionable={mentionable}
              memberIds={thread.kind === "group" ? thread.botIds : undefined}
              placeholder={thread.kind === "direct" ? `Message ${members[0]?.name ?? ""}` : `Message ${title}`}
              working={live.length > 0}
              onSend={onSend}
              onStop={stop}
            />
          </div>
        ) : (
          <div className="px-[max(1.5rem,calc((100%-60rem)/2))] pb-5 pt-2">
            <p className="mx-auto max-w-3xl rounded-[22px] bg-card px-4 py-3 text-center text-[13px] text-muted">
              {me.data ? "This is between bots. Message one of them directly to step in." : null}
            </p>
          </div>
        )}
      </div>
      {/* The panel keeps its width and slides in from the right while the chat
          eases over to make room */}
      <AnimatePresence initial={false}>
        {screen.open ? (
          <motion.div
            key="panel"
            className="flex h-full shrink-0 justify-end overflow-hidden"
            initial={{ width: 0 }}
            animate={{ width: "auto" }}
            exit={{ width: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            <ScreenPanel bots={members} initialBotId={screen.botId ?? live[0]?.botId} controlRequested={screen.control} onClose={() => setScreen({ open: false })} />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
