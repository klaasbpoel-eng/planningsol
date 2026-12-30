import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[4px] text-sm font-semibold ring-offset-background transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 active:scale-[0.985] active:opacity-95",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-[0_1px_2px_rgba(28,74,129,0.24)] hover:bg-[#153a66] dark:shadow-none dark:hover:bg-primary/90",
        destructive: "bg-destructive text-destructive-foreground shadow-[0_1px_2px_rgba(149,18,75,0.22)] hover:bg-destructive/90",
        outline: "border border-input bg-card shadow-[0_1px_1px_rgba(15,35,66,0.04)] hover:bg-accent/70 hover:text-accent-foreground hover:border-primary/35",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-accent/75 hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        accent: "bg-[#f2ca48] text-[#0f2342] shadow-[0_1px_2px_rgba(154,114,9,0.2)] hover:bg-[#e5bc35]",
        success: "bg-success text-success-foreground hover:bg-success/90",
        warning: "bg-warning text-warning-foreground hover:bg-warning/90",
        dryice: "bg-dryice text-dryice-foreground hover:bg-dryice/90",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-[4px] px-3",
        lg: "h-11 rounded-[4px] px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
