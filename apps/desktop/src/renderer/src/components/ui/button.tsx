import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"
import type { ComponentProps } from "react"

import { cn } from "@/lib/utils"

import { Spinner } from "./spinner"

const button = cva(
  // Pills that press in: 120ms color changes, a 50ms press to 0.98
  "inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium outline-none transition-[background-color,color,box-shadow,transform] duration-[120ms] ease-out active:scale-[0.98] active:duration-[50ms] motion-reduce:active:scale-100 disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-fg text-bg hover:bg-fg/85",
        accent: "bg-accent text-accent-fg hover:bg-accent/88",
        secondary: "bg-control text-fg hover:bg-raised dark:hover:bg-[#2c2c2c]",
        ghost: "text-muted hover:bg-hover hover:text-fg",
        outline: "border border-line-strong text-fg hover:bg-hover",
        danger: "bg-danger text-white hover:bg-danger/88",
        "danger-ghost": "text-danger hover:bg-danger/10",
      },
      size: {
        xs: "h-6 px-2.5 text-[12px] [&_svg]:size-3.5",
        sm: "h-7 px-3 text-[12px] [&_svg]:size-3.5",
        md: "h-8 px-3.5 text-[13px] [&_svg]:size-4",
        lg: "h-9 px-4 text-[13px] [&_svg]:size-4",
        icon: "size-8 [&_svg]:size-4",
        "icon-sm": "size-7 [&_svg]:size-4",
        "icon-xs": "size-6 [&_svg]:size-3.5",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
)

type Props = ComponentProps<"button"> & VariantProps<typeof button> & { asChild?: boolean; loading?: boolean }

export function Button({ className, variant, size, asChild, loading, children, disabled, ...props }: Props) {
  const classes = cn(button({ variant, size }), className)
  // Slot needs exactly one child, so asChild buttons skip the spinner
  if (asChild) {
    return (
      <Slot.Root className={classes} {...props}>
        {children}
      </Slot.Root>
    )
  }
  return (
    <button className={classes} disabled={disabled || loading} {...props}>
      {loading ? <Spinner className="size-3.5" /> : null}
      {children}
    </button>
  )
}
