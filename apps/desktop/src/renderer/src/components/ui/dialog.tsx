import { X } from "lucide-react"
import { Dialog as D } from "radix-ui"
import { type ReactNode, useSyncExternalStore } from "react"

import { cn } from "@/lib/utils"

import { Button } from "./button"

export const Dialog = D.Root
export const DialogTrigger = D.Trigger
export const DialogClose = D.Close

export function DialogContent({
  title,
  description,
  children,
  className,
  footer,
}: {
  title: string
  description?: string
  children: ReactNode
  className?: string
  footer?: ReactNode
}) {
  return (
    <D.Portal>
      {/* no-drag: window-drag strips under the dialog would otherwise eat its clicks */}
      <D.Overlay className="no-drag fixed inset-0 z-50 bg-black/45 animate-fade-in" />
      <D.Content
        className={cn(
          "no-drag fixed left-1/2 top-1/2 z-50 flex max-h-[85vh] w-[min(560px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl bg-menu shadow-float outline-none animate-pop-in",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 px-5 pb-1 pt-5">
          <div>
            <D.Title className="text-[15px] font-semibold">{title}</D.Title>
            {description ? <D.Description className="mt-1 text-[13px] text-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
          </div>
          <D.Close className="-mr-1.5 -mt-1 grid size-7 place-items-center rounded-full text-faint transition-colors duration-[120ms] hover:bg-hover hover:text-fg" aria-label="Close">
            <X className="size-4" />
          </D.Close>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">{children}</div>
        {footer ? <div className="flex justify-end gap-2 px-5 pb-5 pt-2">{footer}</div> : null}
      </D.Content>
    </D.Portal>
  )
}

// In-app confirmation in place of the browser's confirm(). Call it from
// anywhere; <ConfirmHost/> (mounted once in the app shell) renders it.
type Ask = { title: string; body?: string; action: string; danger?: boolean; resolve: (ok: boolean) => void }
let current: Ask | null = null
const subs = new Set<() => void>()
const set = (next: Ask | null) => {
  current = next
  for (const fn of subs) fn()
}

export function confirmAction(opts: Omit<Ask, "resolve">): Promise<boolean> {
  current?.resolve(false)
  return new Promise((resolve) => set({ ...opts, resolve }))
}

export function ConfirmHost() {
  const ask = useSyncExternalStore(
    (fn) => (subs.add(fn), () => subs.delete(fn)),
    () => current,
  )
  const close = (ok: boolean) => {
    ask?.resolve(ok)
    set(null)
  }
  return (
    <D.Root open={!!ask} onOpenChange={(o) => !o && close(false)}>
      {ask ? (
        <D.Portal>
          <D.Overlay className="no-drag fixed inset-0 z-50 bg-black/45 animate-fade-in" />
          <D.Content
            className="no-drag fixed left-1/2 top-1/2 z-50 w-[min(380px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-menu p-5 shadow-float outline-none animate-pop-in"
            onOpenAutoFocus={(e) => {
              // Land on the safe choice
              e.preventDefault()
              ;(e.currentTarget as HTMLElement).querySelector<HTMLButtonElement>("[data-cancel]")?.focus()
            }}
          >
            <D.Title className="text-[15px] font-semibold">{ask.title}</D.Title>
            <D.Description className={ask.body ? "mt-1.5 text-[13px] text-muted" : "sr-only"}>{ask.body ?? ask.title}</D.Description>
            <div className="mt-5 flex justify-end gap-2">
              <Button data-cancel variant="ghost" onClick={() => close(false)}>Cancel</Button>
              <Button variant={ask.danger ? "danger" : "primary"} onClick={() => close(true)}>{ask.action}</Button>
            </div>
          </D.Content>
        </D.Portal>
      ) : null}
    </D.Root>
  )
}
