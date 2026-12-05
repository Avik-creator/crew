import { ArrowRight, Check, Laptop, Plug, Plus, Users } from "lucide-react"
import { useEffect, useState } from "react"
import { Link } from "wouter"

import { BotAvatar } from "@/components/bot-avatar"
import { ChiefAvatar } from "@/components/sidebar"
import { Button } from "@/components/ui/button"
import { useBots, useConnectors, useMe, useThreads } from "@/lib/queries"
import { useUI } from "@/lib/ui"
import { cn } from "@/lib/utils"

function Step({ done, title, body, action }: { done: boolean; title: string; body: string; action: React.ReactNode }) {
  return (
    <div className={cn("flex items-center gap-4 rounded-xl bg-card p-4", done && "opacity-60")}>
      <span className={cn("grid size-7 shrink-0 place-items-center rounded-full", done ? "bg-ok text-white" : "bg-control text-transparent ring-1 ring-inset ring-line-strong")}>
        <Check className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium">{title}</p>
        <p className="text-[12px] text-muted">{body}</p>
      </div>
      {done ? null : action}
    </div>
  )
}

export function HomeRoute() {
  const ui = useUI()
  const me = useMe()
  const bots = useBots()
  const threads = useThreads()
  const connectors = useConnectors()
  const [device, setDevice] = useState<{ linked: boolean } | null>(null)
  useEffect(() => void window.crew.device.status().then(setDevice), [])

  const chief = (bots.data ?? []).find((b) => b.role === "chief")
  const botList = (bots.data ?? []).filter((b) => b.role !== "chief")
  const hasGroup = (threads.data ?? []).some((t) => t.kind === "group")
  const hasApp = (connectors.data?.servers ?? []).some((s) => s.connection?.status === "active")
  const hour = new Date().getHours()
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"

  return (
    <div className="h-full overflow-y-auto">
      <div className="drag h-[52px]" />
      <div className="mx-auto max-w-[44rem] px-8 pb-16 pt-6">
        <h1 className="text-[28px] font-semibold tracking-[-0.02em]">
          {greeting}
          {me.data ? `, ${me.data.user.name.split(" ")[0]}` : ""}
        </h1>
        <p className="mt-1 text-[13px] text-muted">Your crew works on its own computer. Give them a job and watch them do it.</p>

        {chief?.directThreadId ? (
          <Link
            href={`/t/${chief.directThreadId}`}
            className="mt-8 flex items-center gap-4 rounded-2xl bg-card p-4 transition-[background-color,transform] duration-[120ms] hover:bg-raised active:scale-[0.99] active:duration-[50ms]"
          >
            <ChiefAvatar bot={chief} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold">Ask {chief.name}</p>
              <p className="text-[12px] text-muted">Say what you need and it sets up the right bots and groups for you.</p>
            </div>
            <ArrowRight className="size-4 text-faint" />
          </Link>
        ) : null}

        {botList.length ? (
          <div className="mt-8 grid grid-cols-2 gap-3">
            {botList.map((b) => (
              <Link
                key={b.id}
                href={b.directThreadId ? `/t/${b.directThreadId}` : "/"}
                className="group flex items-center gap-3 rounded-xl bg-card p-3.5 transition-[background-color,transform] duration-[120ms] hover:bg-raised active:scale-[0.99] active:duration-[50ms]"
              >
                <BotAvatar bot={b} size="lg" working={(threads.data ?? []).some((t) => t.working.includes(b.id))} />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold">{b.name}</p>
                  <p className="truncate text-[12px] text-muted">{b.job}</p>
                  <p className="mt-0.5 text-[12px] text-faint">{b.runsOn === "cloud" ? "Cloud computer" : "Your Mac"}{b.status === "paused" ? " · paused" : ""}</p>
                </div>
              </Link>
            ))}
            <button
              onClick={() => ui.editBot()}
              className="flex items-center justify-center gap-2 rounded-xl bg-card/60 p-3.5 text-[13px] text-muted transition-colors duration-[120ms] hover:bg-card hover:text-fg"
            >
              <Plus className="size-4" /> New bot
            </button>
          </div>
        ) : null}

        <h2 className="mb-3 mt-10 text-[13px] font-semibold tracking-[-0.01em]">Get set up</h2>
        <div className="space-y-2">
          <Step
            done={botList.length > 0}
            title="Create your first bot"
            body={chief ? `Give it a name and a job, or ask ${chief.name} to make one.` : "Give it a name and a job. It gets its own screen on your cloud computer."}
            action={<Button variant="primary" size="sm" onClick={() => ui.editBot()}><Plus /> New bot</Button>}
          />
          <Step
            done={hasApp}
            title="Connect your apps"
            body="GitHub, GitLab, Gmail, Linear, Notion and any MCP server."
            action={<Button size="sm" asChild><Link href="/connections"><Plug /> Connect</Link></Button>}
          />
          <Step
            done={!!device?.linked}
            title="Let bots use this Mac (optional)"
            body="For work that needs your own files or apps. You approve commands."
            action={<Button size="sm" asChild><Link href="/settings"><Laptop /> Set up</Link></Button>}
          />
          <Step
            done={hasGroup}
            title="Put bots in a group"
            body="The right bot answers, and they hand work to each other."
            action={<Button size="sm" onClick={() => ui.editGroup()} disabled={botList.length < 2}><Users /> New group</Button>}
          />
        </div>
      </div>
    </div>
  )
}
