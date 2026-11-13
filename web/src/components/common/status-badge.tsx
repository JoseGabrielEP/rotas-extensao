import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

export type Tone = "neutral" | "success" | "warning" | "info" | "danger" | "primary"

const toneClass: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground",
  success: "bg-success/15 text-success",
  warning: "bg-warning/20 text-[color-mix(in_oklch,var(--warning),black_35%)] dark:text-warning",
  info: "bg-info/15 text-info",
  danger: "bg-destructive/12 text-destructive",
  primary: "bg-primary/12 text-primary",
}

export function ToneBadge({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return (
    <Badge variant="secondary" className={cn("border-transparent font-medium", toneClass[tone], className)}>
      {children}
    </Badge>
  )
}
