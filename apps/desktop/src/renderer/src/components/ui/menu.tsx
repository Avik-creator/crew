import { ContextMenu as C, DropdownMenu as M } from "radix-ui"
import type { ComponentProps, ReactNode } from "react"

import { cn } from "@/lib/utils"

export const Menu = M.Root
export const MenuTrigger = M.Trigger

// Dropdown and right-click menus look and behave the same
const contentClass = "z-50 min-w-48 rounded-xl bg-menu p-1 shadow-float animate-menu-in"
const itemClass =
  "flex h-[30px] cursor-default select-none items-center gap-2.5 rounded-md px-2.5 text-[13px] outline-none transition-colors duration-[120ms] data-[disabled]:opacity-45 data-[highlighted]:bg-hover [&_svg]:size-4 [&_svg]:text-muted"
const dangerClass = "text-danger data-[highlighted]:bg-danger/10 [&_svg]:text-danger"

export function MenuContent({ children, align = "end", className }: { children: ReactNode; align?: "start" | "end" | "center"; className?: string }) {
  return (
    <M.Portal>
      <M.Content
        align={align}
        sideOffset={6}
        collisionPadding={8}
        className={cn(
          contentClass,
          "origin-(--radix-dropdown-menu-content-transform-origin)",
          className,
        )}
      >
        {children}
      </M.Content>
    </M.Portal>
  )
}

export function MenuItem({ className, danger, ...props }: ComponentProps<typeof M.Item> & { danger?: boolean }) {
  return (
    <M.Item
      className={cn(itemClass, danger && dangerClass, className)}
      {...props}
    />
  )
}

export const MenuSeparator = () => <M.Separator className="-mx-1 my-1 h-px bg-line" />
export const MenuLabel = ({ children }: { children: ReactNode }) => (
  <M.Label className="px-2.5 pb-1 pt-1.5 text-[12px] font-medium text-faint">{children}</M.Label>
)

export const ContextMenu = C.Root
export const ContextMenuTrigger = C.Trigger

export function ContextMenuContent({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <C.Portal>
      <C.Content collisionPadding={8} className={cn(contentClass, "origin-(--radix-context-menu-content-transform-origin)", className)}>
        {children}
      </C.Content>
    </C.Portal>
  )
}

export function ContextMenuItem({ className, danger, ...props }: ComponentProps<typeof C.Item> & { danger?: boolean }) {
  return <C.Item className={cn(itemClass, danger && dangerClass, className)} {...props} />
}

export const ContextMenuSeparator = () => <C.Separator className="-mx-1 my-1 h-px bg-line" />
