import { Switch as S, Tooltip as T } from "radix-ui"
import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

export function Switch({ checked, onCheckedChange, disabled }: { checked: boolean; onCheckedChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <S.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      className="relative h-5 w-9 shrink-0 rounded-full bg-control transition-colors duration-[120ms] data-[state=checked]:bg-accent disabled:opacity-50 dark:bg-[#383838]"
    >
      <S.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform duration-[180ms] ease-out-soft data-[state=checked]:translate-x-[18px]" />
    </S.Root>
  )
}

export function Tip({ label, children, side = "bottom" }: { label: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <T.Root delayDuration={350}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} className="z-50 rounded-md bg-menu px-2 py-1 text-[12px] font-medium text-fg shadow-float animate-fade-in">
          {label}
        </T.Content>
      </T.Portal>
    </T.Root>
  )
}

export const TipProvider = T.Provider

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] bg-control px-1 font-sans text-[11px] text-muted", className)}>
      {children}
    </kbd>
  )
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "accent" | "ok" | "warn" | "danger"; className?: string }) {
  const tones = {
    neutral: "bg-control text-muted border-transparent",
    accent: "bg-accent-soft text-accent border-transparent",
    ok: "bg-ok/12 text-ok border-transparent",
    warn: "bg-warn/12 text-warn border-transparent",
    danger: "bg-danger/12 text-danger border-transparent",
  }
  return (
    <span className={cn("inline-flex h-5 items-center gap-1 rounded-full border px-2 text-[12px] font-medium", tones[tone], className)}>
      {children}
    </span>
  )
}

// One line and one action; the icon is a quiet hint, not a hero
export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center px-6 py-16 text-center animate-fade-in">
      <div className="mb-3 text-faint [&_svg]:size-5 [&_svg]:stroke-[1.9]">{icon}</div>
      <h3 className="text-[15px] font-semibold">{title}</h3>
      <p className="mt-1 text-[13px] text-muted">{body}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

export function PageHeader({ title, description, actions, className }: { title: string; description?: string; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn("drag mx-auto flex w-full max-w-[44rem] items-end justify-between gap-4 px-8 pb-4 pt-12", className)}>
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{title}</h1>
        {description ? <p className="mt-1 text-[13px] text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="no-drag flex items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export function Section({ title, description, children, actions }: { title: string; description?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="py-6">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-[13px] font-semibold">{title}</h2>
          {description ? <p className="mt-0.5 text-[12px] text-muted">{description}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  )
}
