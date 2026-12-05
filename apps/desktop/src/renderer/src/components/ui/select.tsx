import { Check, ChevronDown } from "lucide-react"
import { Select as S } from "radix-ui"
import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

export function Select({
  value,
  onValueChange,
  options,
  placeholder,
  className,
}: {
  value: string | undefined
  onValueChange: (v: string) => void
  options: { value: string; label: ReactNode }[]
  placeholder?: string
  className?: string
}) {
  return (
    <S.Root value={value} onValueChange={onValueChange}>
      <S.Trigger
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-transparent bg-inset px-3 text-[13px] outline-none transition-colors duration-[120ms] hover:border-line focus:border-accent data-[placeholder]:text-faint",
          className,
        )}
      >
        <S.Value placeholder={placeholder} />
        <S.Icon>
          <ChevronDown className="size-4 text-faint" />
        </S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content position="popper" sideOffset={6} className="z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] origin-(--radix-select-content-transform-origin) overflow-hidden rounded-xl bg-menu p-1 shadow-float animate-menu-in">
          <S.Viewport>
            {options.map((o) => (
              <S.Item
                key={o.value}
                value={o.value}
                className="relative flex h-[30px] cursor-default select-none items-center rounded-md pl-8 pr-2.5 text-[13px] outline-none data-[highlighted]:bg-hover"
              >
                <S.ItemIndicator className="absolute left-2.5">
                  <Check className="size-3.5" />
                </S.ItemIndicator>
                <S.ItemText>{o.label}</S.ItemText>
              </S.Item>
            ))}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  )
}
