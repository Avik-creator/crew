import RFB from "@novnc/novnc"
import { Clock, Hand, Laptop, Maximize2, MonitorOff, Pause, Pencil, Plus, RefreshCw, X } from "lucide-react"
import { Dialog as D, Tabs } from "radix-ui"
import { useEffect, useRef, useState } from "react"
import { Link } from "wouter"

import { api, serverBase } from "@/lib/api"
import { useMe, useSchedules } from "@/lib/queries"
import { useUI } from "@/lib/ui"
import { describeSchedule } from "@/routes/schedules"
import type { Bot } from "@/lib/types"
import { cn, errorMessage } from "@/lib/utils"

import { BotAvatar } from "./bot-avatar"
import { ResizeHandle, useColumnWidth } from "./resize-handle"
import { Button } from "./ui/button"
import { Switch, Tip } from "./ui/misc"
import { Spinner } from "./ui/spinner"

type State = { kind: "connecting"; slow: boolean } | { kind: "live" } | { kind: "error"; message: string } | { kind: "closed" }

// Open screens outlive the view showing them. Switching the panel's tab, moving
// between chats or opening the large view re-attaches the same connection, so
// a screen that was live stays live instead of connecting from scratch.
type Live = { el: HTMLDivElement; rfb: RFB | null; state: State; subs: Set<(s: State) => void>; drop?: ReturnType<typeof setTimeout>; cancelled: boolean }
const screens = new Map<string, Live>()
const KEEP_MS = 2 * 60_000

function setLive(live: Live, state: State) {
  live.state = state
  for (const fn of live.subs) fn(state)
}

function closeScreen(botId: string) {
  const live = screens.get(botId)
  if (!live) return
  screens.delete(botId)
  live.cancelled = true
  clearTimeout(live.drop)
  live.rfb?.disconnect()
  live.el.remove()
}

function openScreen(botId: string): Live {
  const found = screens.get(botId)
  if (found && found.state.kind !== "error" && found.state.kind !== "closed") {
    clearTimeout(found.drop)
    return found
  }
  if (found) closeScreen(botId)
  const el = document.createElement("div")
  el.style.position = "absolute"
  el.style.inset = "0"
  const live: Live = { el, rfb: null, state: { kind: "connecting", slow: false }, subs: new Set(), cancelled: false }
  screens.set(botId, live)
  setTimeout(() => !live.cancelled && live.state.kind === "connecting" && setLive(live, { kind: "connecting", slow: true }), 4000)
  void (async () => {
    try {
      const { path, password } = await api<{ path: string; password: string }>(`/bots/${botId}/screen-ticket`, { method: "POST" })
      if (live.cancelled) return
      const conn = new RFB(el, `${serverBase().replace(/^http/, "ws")}${path}`, { credentials: { password }, wsProtocols: ["binary"] })
      conn.scaleViewport = true
      conn.resizeSession = false
      conn.background = "transparent"
      conn.qualityLevel = 6
      conn.viewOnly = true
      conn.addEventListener("connect", () => setLive(live, { kind: "live" }))
      conn.addEventListener("disconnect", () => {
        if (live.state.kind !== "error") setLive(live, { kind: "closed" })
        if (screens.get(botId) === live) screens.delete(botId)
      })
      conn.addEventListener("securityfailure", () => setLive(live, { kind: "error", message: "The screen refused the connection." }))
      live.rfb = conn
    } catch (err) {
      if (!live.cancelled) setLive(live, { kind: "error", message: errorMessage(err) })
    }
  })()
  return live
}

// A bot's display on the cloud computer, streamed over VNC through the server.
// View-only by default; "Take control" lets the person use it directly.
function CloudScreen({ bot, control, compact, className }: { bot: Bot; control: boolean; compact?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const rfb = useRef<RFB | null>(null)
  const [state, setState] = useState<State>(() => screens.get(bot.id)?.state ?? { kind: "connecting", slow: false })
  const [attempt, setAttempt] = useState(0)
  // A slow connect only means a cold start when the computer wasn't running
  const asleep = useMe().data?.computer.status !== "running"

  useEffect(() => {
    if (attempt) closeScreen(bot.id)
    const live = openScreen(bot.id)
    ref.current?.appendChild(live.el)
    const sync = (s: State) => {
      rfb.current = live.rfb
      setState(s)
    }
    live.subs.add(sync)
    sync(live.state)
    // Re-fit the picture to wherever it's shown now
    if (live.rfb) live.rfb.scaleViewport = true
    return () => {
      live.subs.delete(sync)
      if (live.rfb) live.rfb.viewOnly = true
      live.el.remove()
      rfb.current = null
      // Kept a while for coming back; closed if nobody does
      if (!live.subs.size && screens.get(bot.id) === live) live.drop = setTimeout(() => !live.subs.size && closeScreen(bot.id), KEEP_MS)
    }
  }, [bot.id, attempt])

  useEffect(() => {
    if (rfb.current) rfb.current.viewOnly = !control
    if (control) rfb.current?.focus()
  }, [control, state.kind])

  return (
    <div className={cn("relative overflow-hidden rounded-xl bg-black", className)}>
      {/* noVNC stops every click on its canvas, even view-only. Without control the
          canvas lets clicks through, so the preview around it can open the large view. */}
      <div ref={ref} className={cn("absolute inset-0 [&_canvas]:!cursor-default", control ? "[&_canvas]:!cursor-auto" : "pointer-events-none")} />
      {state.kind !== "live" ? (
        <div className="absolute inset-0 grid place-items-center bg-card/95 text-center backdrop-blur-sm">
          <div className="max-w-xs px-6">
            {state.kind === "connecting" ? (
              <>
                <Spinner className="mx-auto size-5 text-muted" />
                <p className="mt-3 text-[13px] font-medium">{state.slow && asleep ? "Starting the computer…" : "Connecting…"}</p>
                {state.slow && asleep && !compact ? <p className="mt-1 text-[12px] text-muted">The first start takes up to a minute. After that it wakes in about a second.</p> : null}
              </>
            ) : (
              <>
                <MonitorOff className="mx-auto size-5 text-muted" />
                <p className="mt-3 text-[13px] font-medium">{state.kind === "closed" ? "Screen disconnected" : "Couldn't open the screen"}</p>
                {state.kind === "error" && !compact ? <p className="mt-1 text-[12px] text-muted">{state.message}</p> : null}
                <Button
                  size="sm"
                  className="mt-3"
                  onClick={(e) => {
                    e.stopPropagation()
                    setAttempt((a) => a + 1)
                  }}
                >
                  <RefreshCw /> Try again
                </Button>
              </>
            )}
          </div>
        </div>
      ) : null}
      {control && state.kind === "live" ? (
        <div className="pointer-events-none absolute inset-0 rounded-xl ring-2 ring-inset ring-accent" />
      ) : null}
    </div>
  )
}

// The bot's screen, large, for watching closely or taking control
function ScreenViewer({
  bot,
  open,
  onOpenChange,
  control,
  onControl,
}: {
  bot: Bot
  open: boolean
  onOpenChange: (open: boolean) => void
  control: boolean
  onControl: (v: boolean) => void
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        {/* no-drag: Electron's window-drag strips under the headers would otherwise eat clicks on the top of the dialog */}
        <D.Overlay className="no-drag fixed inset-0 z-50 bg-black/55 animate-fade-in" />
        <D.Content className="no-drag fixed inset-6 z-50 flex flex-col rounded-2xl bg-menu p-3 shadow-float outline-none animate-pop-in">
          <div className="flex items-center justify-between gap-3 px-1 pb-3">
            <D.Title className="flex items-center gap-2 text-[14px] font-semibold">
              <BotAvatar bot={bot} size="sm" /> {bot.name}’s screen
            </D.Title>
            <D.Description className="sr-only">Live view of {bot.name}’s screen on the cloud computer</D.Description>
            <div className="flex items-center gap-3">
              <Tip label={control ? "You're in control. The bot can still act." : "Use the screen yourself"}>
                <label className="flex items-center gap-2 text-[12px] text-muted">
                  <Hand className="size-3.5" /> Take control
                  <Switch checked={control} onCheckedChange={onControl} />
                </label>
              </Tip>
              <D.Close asChild>
                <Button size="icon-sm" variant="ghost" aria-label="Close">
                  <X />
                </Button>
              </D.Close>
            </div>
          </div>
          <CloudScreen bot={bot} control={control} className="min-h-0 flex-1" />
          <p className="pt-2 text-center text-[12px] text-faint">Shared cloud computer · logins and files are shared by all bots</p>
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

function Routines({ bot }: { bot: Bot }) {
  const schedules = useSchedules()
  const mine = (schedules.data ?? []).filter((s) => s.botId === bot.id)
  return (
    <section>
      <div className="mb-1 flex items-center justify-between">
        <p className="text-[12px] text-faint">{mine.length ? `${mine.length} scheduled` : "Nothing scheduled yet"}</p>
        <Tip label="New routine">
          <Button size="icon-sm" asChild aria-label="New routine">
            <Link href="/schedules">
              <Plus />
            </Link>
          </Button>
        </Tip>
      </div>
      {mine.length ? (
        <ul className="flex flex-col gap-1.5">
          {mine.map((s) => (
            <li key={s.id}>
              <Link href="/schedules" className="flex items-center gap-2.5 rounded-xl bg-card px-3 py-2.5 transition-colors duration-[120ms] hover:bg-raised">
                {s.enabled ? <Clock className="size-4 shrink-0 text-ok" /> : <Pause className="size-4 shrink-0 text-muted" />}
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-[13px] font-medium", !s.enabled && "text-muted")}>{s.name}</span>
                  <span className="block truncate text-[12px] text-muted">{describeSchedule(s)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[13px] leading-relaxed text-muted">Ask {bot.name} or your main assistant to do something every day or every week.</p>
      )}
    </section>
  )
}

const tab =
  "h-7 rounded-full px-3 text-[13px] font-medium text-muted transition-colors duration-[120ms] hover:text-fg data-[state=active]:bg-control data-[state=active]:text-fg"

// The right-hand panel, after Rakazo's bot panel: who the bot is, then tabs for
// its computer and its routines. The live preview opens large on a click.
export function ScreenPanel({ bots, initialBotId, onClose, controlRequested }: { bots: Bot[]; initialBotId?: string; onClose: () => void; controlRequested?: boolean }) {
  const ui = useUI()
  const [selected, setSelected] = useState(initialBotId ?? bots[0]?.id)
  const [expanded, setExpanded] = useState(!!controlRequested)
  const [control, setControl] = useState(!!controlRequested)
  const { width, setWidth } = useColumnWidth("crew:panel-width", 384, 320, 640)
  const bot = bots.find((b) => b.id === selected) ?? bots[0]

  useEffect(() => {
    if (initialBotId) setSelected(initialBotId)
  }, [initialBotId])
  useEffect(() => {
    if (controlRequested) {
      setControl(true)
      setExpanded(true)
    }
  }, [controlRequested])

  if (!bot) return null

  return (
    <aside className="relative flex h-full shrink-0 flex-col bg-sidebar" style={{ width }}>
      <ResizeHandle side="start" width={width} onWidth={setWidth} label="Resize panel" />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-[17px]">
        <div className="mb-4 flex items-center justify-between gap-2">
          {bots.length > 1 ? (
            <div className="flex flex-wrap gap-1" role="tablist" aria-label="Which bot">
              {bots.map((b) => (
                <Tip key={b.id} label={b.name}>
                  <button
                    role="tab"
                    aria-selected={b.id === bot.id}
                    onClick={() => setSelected(b.id)}
                    className={cn("rounded-full p-0.5 transition-opacity", b.id === bot.id ? "ring-2 ring-fg/70" : "opacity-60 hover:opacity-100")}
                  >
                    <BotAvatar bot={b} size="sm" />
                  </button>
                </Tip>
              ))}
            </div>
          ) : (
            <span />
          )}
          <Tip label="Close">
            <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label="Close panel">
              <X className="size-4!" strokeWidth={1.8} />
            </Button>
          </Tip>
        </div>

        <div className="flex flex-col items-center pb-5 text-center">
          <BotAvatar bot={bot} size="xl" className="size-[76px]" />
          <h2 className="mt-3 text-[22px] font-semibold leading-7 tracking-[-0.012em]">{bot.name}</h2>
          <p className="mt-0.5 line-clamp-2 max-w-[90%] text-[13px] text-muted">{bot.job}</p>
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => ui.editBot(bot)}>
            <Pencil /> Edit
          </Button>
        </div>

        <Tabs.Root defaultValue="computer">
          <Tabs.List className="flex w-full justify-center gap-1" aria-label={`${bot.name}’s details`}>
            <Tabs.Trigger value="computer" className={tab}>
              Computer
            </Tabs.Trigger>
            <Tabs.Trigger value="routines" className={tab}>
              Routines
            </Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="computer" forceMount className="pt-4 outline-none animate-fade-in data-[state=inactive]:hidden">
            {bot.runsOn === "cloud" ? (
              <>
                {/* A div, not a button: the preview can hold its own "Try again" button */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setExpanded(true)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      setExpanded(true)
                    }
                  }}
                  className="group relative block aspect-[16/10] w-full cursor-pointer overflow-hidden rounded-[14px] bg-black text-left"
                  aria-label={`Open ${bot.name}’s screen`}
                >
                  {/* One live connection at a time: the preview steps aside while the large view is open */}
                  {expanded ? (
                    <div className="absolute inset-0 grid place-items-center bg-raised text-[12px] text-faint">Open in the large view</div>
                  ) : (
                    <CloudScreen key={bot.id} bot={bot} control={false} compact className="absolute inset-0 rounded-[14px] border-0" />
                  )}
                  <span className="pointer-events-none absolute inset-0 grid place-items-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    <span className="flex h-8 items-center gap-1.5 rounded-full bg-menu px-3.5 text-[13px] font-medium text-fg shadow-float">
                      <Maximize2 className="size-3.5" /> Open
                    </span>
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] text-muted">{bot.name}’s screen</span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-full"
                    onClick={() => {
                      setControl(true)
                      setExpanded(true)
                    }}
                  >
                    <Hand /> Take control
                  </Button>
                </div>
                <p className="mt-3 text-[12px] leading-relaxed text-faint">Shared cloud computer. Logins and files are shared by all your bots.</p>
              </>
            ) : (
              <div className="flex flex-col items-center gap-2 rounded-xl bg-card px-6 py-7 text-center">
                <Laptop className="size-5 text-muted" />
                <p className="text-[13px] text-muted">Works on your Mac. A purple frame shows while it’s in control; ⌘⇧Esc stops it.</p>
              </div>
            )}
          </Tabs.Content>
          <Tabs.Content value="routines" className="pt-4 outline-none animate-fade-in">
            <Routines bot={bot} />
          </Tabs.Content>
        </Tabs.Root>
      </div>
      {bot.runsOn === "cloud" ? (
        <ScreenViewer
          bot={bot}
          open={expanded}
          onOpenChange={(open) => {
            setExpanded(open)
            if (!open) setControl(false)
          }}
          control={control}
          onControl={setControl}
        />
      ) : null}
    </aside>
  )
}
