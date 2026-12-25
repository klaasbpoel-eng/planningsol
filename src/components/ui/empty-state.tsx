import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  CalendarX2,
  ClipboardList,
  Package,
  Users,
  Snowflake,
  Cylinder,
  Search,
  Inbox,
  Bell,
  type LucideIcon,
} from "lucide-react";

type EmptyStateVariant =
  | "calendar"
  | "tasks"
  | "orders"
  | "customers"
  | "dryice"
  | "gascylinder"
  | "search"
  | "notifications"
  | "generic";

interface EmptyStateProps {
  variant?: EmptyStateVariant;
  title?: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
  size?: "sm" | "md" | "lg";
}

const variantConfig: Record<
  EmptyStateVariant,
  { icon: LucideIcon; defaultTitle: string; defaultDescription: string; colors: string }
> = {
  calendar: {
    icon: CalendarX2,
    defaultTitle: "Geen items gepland",
    defaultDescription: "Er zijn geen verlofaanvragen of taken voor deze periode.",
    colors: "bg-primary/10 border-primary/20 text-primary",
  },
  tasks: {
    icon: ClipboardList,
    defaultTitle: "Geen taken",
    defaultDescription: "Er zijn nog geen taken toegewezen.",
    colors: "bg-sol-blue/10 border-sol-blue/20 text-sol-blue dark:bg-sol-sky/15 dark:border-sol-sky/25 dark:text-sol-sky",
  },
  orders: {
    icon: Package,
    defaultTitle: "Geen orders",
    defaultDescription: "Er zijn geen orders voor deze periode.",
    colors: "bg-warning/10 border-warning/25 text-warning",
  },
  customers: {
    icon: Users,
    defaultTitle: "Geen klanten",
    defaultDescription: "Er zijn nog geen klanten toegevoegd.",
    colors: "bg-success/10 border-success/25 text-success",
  },
  dryice: {
    icon: Snowflake,
    defaultTitle: "Geen droogijs orders",
    defaultDescription: "Er zijn geen droogijs orders voor deze datum.",
    colors: "bg-dryice/10 border-dryice/25 text-dryice",
  },
  gascylinder: {
    icon: Cylinder,
    defaultTitle: "Geen gascilinder orders",
    defaultDescription: "Er zijn geen gascilinder orders voor deze datum.",
    colors: "bg-sol-blue/10 border-sol-blue/20 text-sol-blue dark:bg-sol-sky/15 dark:border-sol-sky/25 dark:text-sol-sky",
  },
  search: {
    icon: Search,
    defaultTitle: "Geen resultaten",
    defaultDescription: "Probeer andere zoektermen of filters.",
    colors: "bg-muted border-border text-muted-foreground",
  },
  notifications: {
    icon: Bell,
    defaultTitle: "Geen notificaties",
    defaultDescription: "Je bent helemaal bij!",
    colors: "bg-sol-sky/15 border-sol-sky/30 text-sol-blue dark:text-sol-sky",
  },
  generic: {
    icon: Inbox,
    defaultTitle: "Geen gegevens",
    defaultDescription: "Er zijn nog geen gegevens beschikbaar.",
    colors: "bg-muted border-border text-muted-foreground",
  },
};

const sizeConfig = {
  sm: {
    container: "py-6",
    iconContainer: "w-11 h-11 rounded-xl",
    icon: "w-5 h-5",
    title: "text-sm",
    description: "text-xs",
  },
  md: {
    container: "py-10",
    iconContainer: "w-14 h-14 rounded-2xl",
    icon: "w-6 h-6",
    title: "text-base",
    description: "text-sm",
  },
  lg: {
    container: "py-14",
    iconContainer: "w-16 h-16 rounded-2xl",
    icon: "w-7 h-7",
    title: "text-lg",
    description: "text-sm",
  },
};

const EmptyState = React.memo(function EmptyState({
  variant = "generic",
  title,
  description,
  action,
  className,
  size = "md",
}: EmptyStateProps) {
  const config = variantConfig[variant];
  const sizes = sizeConfig[size];
  const Icon = config.icon;
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      className={cn(
        "flex flex-col items-center justify-center text-center",
        sizes.container,
        className
      )}
    >
      {/* Crisp bordered SOL icon tile */}
      <div
        className={cn(
          "mb-4 flex items-center justify-center border shadow-xs",
          config.colors,
          sizes.iconContainer
        )}
        aria-hidden="true"
      >
        <Icon className={sizes.icon} strokeWidth={1.75} />
      </div>

      {/* Title */}
      <h3 className={cn("font-semibold font-display text-foreground mb-1", sizes.title)}>
        {title || config.defaultTitle}
      </h3>

      {/* Description */}
      <p className={cn("text-muted-foreground max-w-[300px] leading-relaxed", sizes.description)}>
        {description || config.defaultDescription}
      </p>

      {/* Action button */}
      {action && (
        <div className="mt-4">
          <Button
            onClick={action.onClick}
            size={size === "sm" ? "sm" : "default"}
            className="gap-2"
          >
            {action.label}
          </Button>
        </div>
      )}
    </motion.div>
  );
});

EmptyState.displayName = "EmptyState";

export { EmptyState, type EmptyStateVariant };
