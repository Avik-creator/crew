import { Archive, Bell, Bot as BotIcon, Brain, MoreHorizontal, CalendarClock, ChevronDown, LogOut, Plug, Plus, Search, Settings, Sparkles, Users } from "lucide-react"
import { useState, type ReactNode } from "react"
import { Link, useLocation } from "wouter"

import { prefetchMessages, useApprovals, useBots, useMe, useTakeovers, useThreads } from "@/lib/queries"
import type { Bot, Thread } from "@/lib/types"
import { ActionItems, useThreadActions } from "@/lib/thread-actions"
import { useUI } from "@/lib/ui"
import { cn, shortTime } from "@/lib/utils"

import { AvatarStack, BotAvatar, GroupAvatar } from "./bot-avatar"
import { ResizeHandle, useColumnWidth } from "./resize-handle"
import { Tip } from "./ui/misc"
import { ContextMenu, ContextMenuContent, ContextMenuTrigger, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "./ui/menu"

// A small icon button in the sidebar's header
function HeaderButton({ label, onClick, active, count, children }: { label: string; onClick: () => void; active?: boolean; count?: number; children: ReactNode }) {
  return (
    <Tip label={label}>
      <button
        onClick={onClick}
        aria-label={count ? `${label}, ${count} waiting` : label}
        className={cn(
          "no-drag relative grid size-8 place-items-center rounded-full bg-control text-fg/80 transition-[background-color,color,transform] duration-[120ms] hover:bg-raised hover:text-fg active:scale-[0.96] active:duration-[50ms] [&_svg]:size-4 [&_svg]:stroke-[1.9]",
          active && "bg-raised text-fg",
        )}
      >
        {children}
        {count ? <span className="absolute right-0 top-0 size-2.5 rounded-full bg-accent ring-2 ring-sidebar" /> : null}
      </button>
    </Tip>
  )
}

// Previews are stored as the raw message; drop Markdown marks so they read cleanly
const plainPreview = (text: string) =>
  text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|~~|`/g, "")
    .replace(/(^|\n)\s*([#>]+|[-*] )\s*/g, "$1")
    .replace(/\s+/g, " ")
    .trim()

// The main assistant's face carries a small spark, so it reads as the one in charge
export function ChiefAvatar({ bot, working, size = "md" }: { bot: Bot; working?: boolean; size?: "md" | "lg" | "xl" }) {
  return (
    <span className="relative inline-flex shrink-0">
      <BotAvatar bot={bot} size={size} working={working} />
      <span className="absolute -right-0.5 -bottom-0.5 grid size-3.5 place-items-center rounded-full bg-fg text-bg ring-2 ring-bg" aria-label="Main assistant">
        <Sparkles className="size-2" strokeWidth={2.5} />
      </span>
    </span>
  )
}

function ThreadItem({ thread, bot, label, avatar, placeholder }: { thread: Thread; bot?: Bot; label: string; avatar: ReactNode; placeholder?: string }) {
  const [location] = useLocation()
  const actions = useThreadActions(thread, bot)
  const [menuOpen, setMenuOpen] = useState(false)
  const active = location === `/t/${thread.id}`
  const working = thread.working.length > 0
  const unread = thread.unread && !active
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        {/* The row and its "…" button are siblings, so the button isn't a button inside a link */}
        <div className="group/row relative">
          <Link
            href={`/t/${thread.id}`}
            // Most of the load happens between pointing at a chat and clicking it
            onPointerEnter={() => prefetchMessages(thread.id)}
            onFocus={() => prefetchMessages(thread.id)}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 transition-colors duration-[120ms] data-[state=open]:bg-hover",
              active ? "bg-control" : "hover:bg-hover",
              menuOpen && !active && "bg-hover",
            )}
          >
            {avatar}
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className={cn("min-w-0 flex-1 truncate text-[14px] leading-5 text-fg", unread ? "font-semibold" : "font-medium")}>{label}</span>
                {thread.lastMessageAt ? (
                  <span className={cn("shrink-0 text-[12px] tabular-nums text-faint transition-opacity duration-[120ms] group-hover/row:opacity-0", menuOpen && "opacity-0")}>
                    {shortTime(thread.lastMessageAt)}
                  </span>
                ) : null}
                {unread ? <span className="size-2 shrink-0 rounded-full bg-accent" aria-label="Unread" /> : null}
              </span>
              <span className={cn("block truncate text-[13px] leading-[18px]", working ? "font-medium text-accent" : unread ? "text-fg/80" : "text-muted")}>
                {working ? "Working…" : plainPreview(thread.lastMessagePreview) || placeholder || ""}
              </span>
            </span>
          </Link>
          <Menu open={menuOpen} onOpenChange={setMenuOpen}>
            <MenuTrigger
              aria-label={`More for ${label}`}
              className={cn(
                "absolute right-2 top-1.5 grid size-6 place-items-center rounded-md text-muted opacity-0 transition-[opacity,background-color] duration-[120ms] hover:bg-raised hover:text-fg focus-visible:opacity-100 group-hover/row:opacity-100 data-[state=open]:bg-raised data-[state=open]:opacity-100",
              )}
            >
              <MoreHorizontal className="size-4" />
            </MenuTrigger>
            <MenuContent align="start">
              <ActionItems actions={actions} via="menu" />
            </MenuContent>
          </Menu>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ActionItems actions={actions} via="context" />
      </ContextMenuContent>
    </ContextMenu>
  )
}

function Group({ title, action, children, defaultOpen = true }: { title: string; action?: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="pt-4">
      <div className="flex items-center justify-between gap-2 pr-1">
        <button
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="group flex flex-1 items-center gap-1 rounded-md px-2.5 py-1 text-left text-[12px] font-medium text-faint transition-colors duration-[120ms] hover:text-muted"
        >
          {title}
          <ChevronDown className={cn("size-3.5 opacity-0 transition-[transform,opacity] duration-200 group-hover:opacity-100", !open && "-rotate-90 opacity-100")} />
        </button>
        {action}
      </div>
      {/* Rows fold away instead of vanishing */}
      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-out-soft motion-reduce:transition-none",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr] opacity-0",
        )}
        inert={!open}
      >
        <div className="flex min-h-0 flex-col gap-0.5 overflow-hidden pt-0.5">{children}</div>
      </div>
    </div>
  )
}

export function Sidebar({ onSignOut }: { onSignOut: () => void }) {
  const ui = useUI()
  const me = useMe()
  const bots = useBots()
  const threads = useThreads()
  const approvals = useApprovals()
  const takeovers = useTakeovers()
  const [location, navigate] = useLocation()
  const { width, setWidth } = useColumnWidth("crew:sidebar-width", 280, 240, 480)
  const botList = (bots.data ?? []).filter((b) => b.status !== "hidden")
  const byId = new Map(botList.map((b) => [b.id, b]))
  const all = threads.data ?? []
  const chief = botList.find((b) => b.role === "chief")
  const chiefThread = chief ? all.find((t) => t.id === chief.directThreadId) : undefined
  const direct = all.filter((t) => t.kind === "direct" && t.id !== chiefThread?.id)
  const groups = all.filter((t) => t.kind === "group")
  const botChats = all.filter((t) => t.kind === "bot")
  const inboxCount = (approvals.data?.length ?? 0) + (takeovers.data?.length ?? 0)
  const initial = (me.data?.user.name ?? "?").slice(0, 1).toUpperCase()

  return (
    <aside className="relative flex h-full shrink-0 flex-col bg-sidebar" style={{ width }}>
      {/* The traffic lights sit in the first 72px; the rest of the strip drags the window */}
      <div className="drag flex shrink-0 items-center justify-between px-3 pb-2 pt-3">
        <span className="h-3 w-[72px] shrink-0" />
        <div className="flex items-center gap-1.5">
          <HeaderButton label="Search  ⌘K" onClick={ui.openPalette}>
            <Search />
          </HeaderButton>
          <HeaderButton label="Inbox" onClick={() => navigate("/inbox")} active={location === "/inbox"} count={inboxCount}>
            <Bell />
          </HeaderButton>
          <Menu>
            <Tip label="New">
              <MenuTrigger asChild>
                <button
                  aria-label="New bot or group"
                  className="no-drag grid size-8 place-items-center rounded-full bg-control text-fg/80 transition-[background-color,color,transform] duration-[120ms] hover:bg-raised hover:text-fg active:scale-[0.96] active:duration-[50ms] data-[state=open]:bg-raised [&_svg]:size-4 [&_svg]:stroke-[1.9]"
                >
                  <Plus />
                </button>
              </MenuTrigger>
            </Tip>
            <MenuContent align="end" className="w-44">
              <MenuItem onSelect={() => ui.editBot()}>
                <BotIcon /> New bot
              </MenuItem>
              <MenuItem onSelect={() => ui.editGroup()}>
                <Users /> New group
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-2.5">
        {chief && chiefThread ? (
          <ThreadItem
            thread={chiefThread}
            bot={chief}
            label={chief.name}
            avatar={<ChiefAvatar bot={chief} working={chiefThread.working.length > 0} size="lg" />}
            placeholder="Ask me to set up bots for you"
          />
        ) : null}
        <Group title="Bots">
          {direct.map((t) => {
            const bot = byId.get(t.botIds[0] ?? "")
            if (!bot) return null
            return (
              <ThreadItem
                key={t.id}
                thread={t}
                bot={bot}
                label={bot.name}
                avatar={<BotAvatar bot={bot} size="lg" working={t.working.length > 0} className={bot.status === "paused" ? "opacity-50" : ""} />}
              />
            )
          })}
          {!direct.length ? (
            <button
              onClick={() => ui.editBot()}
              className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-[14px] text-muted transition-colors duration-[120ms] hover:bg-hover hover:text-fg"
            >
              <span className="grid size-10 place-items-center rounded-full bg-control">
                <Plus className="size-4" />
              </span>
              Create your first bot
            </button>
          ) : null}
        </Group>

        {groups.length ? (
          <Group title="Groups">
            {groups.map((t) => (
              <ThreadItem key={t.id} thread={t} label={t.name ?? "Group"} avatar={<GroupAvatar bots={t.botIds.map((id) => byId.get(id))} size="lg" />} />
            ))}
          </Group>
        ) : null}

        {botChats.length ? (
          <Group title="Between bots" defaultOpen={false}>
            {botChats.map((t) => {
              const pair = t.botIds.map((id) => byId.get(id))
              return <ThreadItem key={t.id} thread={t} label={pair.map((b) => b?.name ?? "?").join(" ↔ ")} avatar={<AvatarStack bots={pair} size="md" />} />
            })}
          </Group>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-2 px-3 py-3">
        <Menu>
          <MenuTrigger
            className="grid size-9 shrink-0 place-items-center rounded-full bg-control text-[14px] font-medium transition-[background-color,transform] duration-[120ms] hover:bg-raised active:scale-[0.96] data-[state=open]:bg-raised"
            aria-label="Account and settings"
          >
            {initial}
          </MenuTrigger>
          <MenuContent align="start" className="w-64">
            <div className="px-2.5 py-2">
              <p className="truncate text-[13px] font-medium">{me.data?.user.name}</p>
              <p className="truncate text-[12px] text-faint">{me.data?.user.email}</p>
            </div>
            <MenuSeparator />
            <MenuItem asChild>
              <Link href="/settings">
                <Settings /> Settings
              </Link>
            </MenuItem>
            <MenuItem asChild>
              <Link href="/schedules">
                <CalendarClock /> Schedules
              </Link>
            </MenuItem>
            <MenuItem asChild>
              <Link href="/memory">
                <Brain /> Memory
              </Link>
            </MenuItem>
            <MenuItem asChild>
              <Link href="/archived">
                <Archive /> Archived
              </Link>
            </MenuItem>
            <MenuSeparator />
            <MenuItem danger onSelect={onSignOut}>
              <LogOut /> Sign out
            </MenuItem>
          </MenuContent>
        </Menu>
        <Link
          href="/connections"
          className={cn(
            "flex h-9 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-control px-4 text-[14px] font-medium transition-[background-color,transform] duration-[120ms] hover:bg-raised active:scale-[0.98] active:duration-[50ms]",
            location === "/connections" && "bg-raised",
          )}
        >
          <span className="truncate">Connect apps</span>
          <Plug className="size-4 shrink-0 text-muted" strokeWidth={1.9} />
        </Link>
      </div>
      <ResizeHandle side="end" width={width} onWidth={setWidth} label="Resize sidebar" />
    </aside>
  )
}
