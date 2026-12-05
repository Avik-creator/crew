import { DONE_TURN_S, type AvatarState } from "open-bot-avatar"
import { mountAvatar, trackPointer, type MountedAvatar } from "open-bot-avatar/dom"
import { memo, useEffect, useRef, useState } from "react"

import type { Bot, BotColor } from "@/lib/types"
import { cn } from "@/lib/utils"

import { bodyFor, isBodyId } from "./avatar-bodies"

export const BOT_COLORS: Record<BotColor, { bg: string; fg: string; ring: string; hex: string }> = {
  violet: { bg: "bg-violet-500/15", fg: "text-violet-500 dark:text-violet-400", ring: "ring-violet-500/50", hex: "#8b5cf6" },
  blue: { bg: "bg-blue-500/15", fg: "text-blue-600 dark:text-blue-400", ring: "ring-blue-500/50", hex: "#3b82f6" },
  emerald: { bg: "bg-emerald-500/15", fg: "text-emerald-600 dark:text-emerald-400", ring: "ring-emerald-500/50", hex: "#10b981" },
  amber: { bg: "bg-amber-500/15", fg: "text-amber-600 dark:text-amber-400", ring: "ring-amber-500/50", hex: "#f59e0b" },
  rose: { bg: "bg-rose-500/15", fg: "text-rose-600 dark:text-rose-400", ring: "ring-rose-500/50", hex: "#f43f5e" },
  cyan: { bg: "bg-cyan-500/15", fg: "text-cyan-600 dark:text-cyan-400", ring: "ring-cyan-500/50", hex: "#06b6d4" },
  orange: { bg: "bg-orange-500/15", fg: "text-orange-600 dark:text-orange-400", ring: "ring-orange-500/50", hex: "#f97316" },
  pink: { bg: "bg-pink-500/15", fg: "text-pink-600 dark:text-pink-400", ring: "ring-pink-500/50", hex: "#ec4899" },
}

export const colorOf = (bot: Pick<Bot, "color"> | undefined) => BOT_COLORS[bot?.color ?? "violet"] ?? BOT_COLORS.violet

const SIZES = {
  "2xs": "size-3.5",
  xs: "size-5",
  sm: "size-6",
  md: "size-8",
  lg: "size-10",
  xl: "size-16",
} as const

const EMOJI = { "2xs": "text-[8px]", xs: "text-[11px]", sm: "text-[13px]", md: "text-[17px]", lg: "text-[21px]", xl: "text-[34px]" } as const

// One pointer listener for every live avatar on the page
let pointerUsers = 0
let stopPointer: (() => void) | null = null
function usePointer(on: boolean) {
  useEffect(() => {
    if (!on) return
    if (!pointerUsers++) stopPointer = trackPointer()
    return () => {
      if (!--pointerUsers) {
        stopPointer?.()
        stopPointer = null
      }
    }
  }, [on])
}

// After a run ends the bot celebrates once, then rests
const CHEER_MS = DONE_TURN_S * 1000 + 300
function useCheer(working: boolean) {
  const [cheering, setCheering] = useState(false)
  const was = useRef(working)
  useEffect(() => {
    if (was.current && !working) {
      setCheering(true)
      const t = setTimeout(() => setCheering(false), CHEER_MS)
      was.current = working
      return () => clearTimeout(t)
    }
    was.current = working
  }, [working])
  return cheering
}

type AvatarBot = Pick<Bot, "name" | "color" | "avatar"> & { id?: string }

// The bot's body in its color, from open-bot-avatar. Lists draw a still
// picture; a bot comes alive while it works, cheers when it's done, and big
// avatars (headers, the bot panel) are always live and watch the pointer.
const Body = memo(function Body({ bot, working, live }: { bot: AvatarBot; working: boolean; live: boolean }) {
  const host = useRef<HTMLSpanElement>(null)
  const mounted = useRef<MountedAvatar | null>(null)
  const cheering = useCheer(working)
  const animate = live || working || cheering
  const state: AvatarState = working ? "working" : cheering ? "done" : "idle"
  const definition = bodyFor({ id: bot.id ?? bot.name, avatar: bot.avatar })
  const color = colorOf(bot).hex
  usePointer(live)

  useEffect(() => {
    if (!host.current) return
    mounted.current = mountAvatar(host.current, { definition, color, state, still: !animate, followPointer: live, reducedMotion: "system", label: "" })
    return () => {
      mounted.current?.destroy()
      mounted.current = null
    }
    // Mounted once; later changes go through update()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    mounted.current?.update({ definition, color, state, still: !animate, followPointer: live })
  }, [definition, color, state, animate, live])

  return <span ref={host} className="block size-full [&>*]:size-full" aria-hidden />
})

export function BotAvatar({
  bot,
  size = "md",
  working = false,
  live,
  className,
}: {
  bot: AvatarBot | undefined
  size?: keyof typeof SIZES
  working?: boolean
  // Always animated, not only while working (for the one big avatar on screen)
  live?: boolean
  className?: string
}) {
  const c = colorOf(bot)
  // Older bots and ones the assistant made may carry an emoji instead of a body
  const emoji = bot?.avatar && !isBodyId(bot.avatar) ? bot.avatar : null
  return (
    <span className={cn("relative inline-grid shrink-0 place-items-center", SIZES[size], emoji && cn("rounded-full", c.bg), className)} role="img" aria-label={bot?.name ?? "Bot"}>
      {emoji ? (
        <>
          <span className={cn("leading-none", EMOJI[size])}>{emoji}</span>
          {working ? <span className={cn("absolute -inset-[3px] rounded-full ring-2 animate-pulse-soft", c.ring)} aria-hidden /> : null}
        </>
      ) : bot ? (
        <Body bot={bot} working={working} live={live ?? size === "xl"} />
      ) : null}
    </span>
  )
}

export function AvatarStack({ bots, max = 3, size = "sm" }: { bots: (Bot | undefined)[]; max?: number; size?: "xs" | "sm" | "md" }) {
  const shown = bots.filter(Boolean).slice(0, max) as Bot[]
  return (
    <span className="flex items-center -space-x-1">
      {shown.map((b) => (
        <BotAvatar key={b.id} bot={b} size={size} />
      ))}
      {bots.length > max ? <span className="ms-1.5 text-[11px] font-medium text-muted">+{bots.length - max}</span> : null}
    </span>
  )
}

// Up to three bodies sharing one avatar-sized tile, for group chats
export function GroupAvatar({ bots, size = "md", className }: { bots: (Bot | undefined)[]; size?: "sm" | "md" | "lg"; className?: string }) {
  const shown = bots.filter(Boolean).slice(0, 3) as Bot[]
  const box = { sm: "size-6", md: "size-8", lg: "size-10" }[size]
  if (shown.length < 2) return <BotAvatar bot={shown[0]} size={size} className={className} />
  const slots = shown.length === 2 ? ["left-0 top-0 w-[64%]", "right-0 bottom-0 w-[64%]"] : ["left-[18%] top-0 w-[64%]", "left-0 bottom-0 w-[54%]", "right-0 bottom-0 w-[54%]"]
  return (
    <span className={cn("relative inline-block shrink-0 rounded-[30%] bg-control", box, className)} role="img" aria-label={shown.map((b) => b.name).join(", ")}>
      {shown.map((b, i) => (
        <span key={b.id} className={cn("absolute aspect-square", slots[i])}>
          <BotAvatar bot={b} size="md" className="size-full" />
        </span>
      ))}
    </span>
  )
}
