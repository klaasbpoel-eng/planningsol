import { useMemo, useState } from "react";
import { Building2, ChevronsUpDown, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn, formatNumber } from "@/lib/utils";

export interface CustomerFilterOption {
  id: string | null;
  name: string;
  count?: number;
}

interface CustomerMultiSelectProps {
  customers: CustomerFilterOption[];
  selectedCustomers: string[];
  onSelectionChange: (selected: string[]) => void;
  placeholder?: string;
  className?: string;
}

export function CustomerMultiSelect({
  customers,
  selectedCustomers,
  onSelectionChange,
  placeholder = "Alle klanten",
  className = "",
}: CustomerMultiSelectProps) {
  const [open, setOpen] = useState(false);

  const sortedCustomers = useMemo(() => {
    return [...customers].sort((a, b) => {
      const diff = (b.count ?? 0) - (a.count ?? 0);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name, "nl");
    });
  }, [customers]);

  const isActive = selectedCustomers.length > 0;

  const displayText = useMemo(() => {
    if (!isActive) return placeholder;
    if (selectedCustomers.length === 1) {
      const customer = sortedCustomers.find(
        (c) => (c.id || c.name) === selectedCustomers[0],
      );
      return customer?.name || selectedCustomers[0];
    }
    return `${selectedCustomers.length} klanten gekozen`;
  }, [isActive, placeholder, selectedCustomers, sortedCustomers]);

  const handleCustomerToggle = (customerKey: string) => {
    if (selectedCustomers.includes(customerKey)) {
      onSelectionChange(selectedCustomers.filter((k) => k !== customerKey));
    } else {
      onSelectionChange([...selectedCustomers, customerKey]);
    }
  };

  const clearAll = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    onSelectionChange([]);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Filter op klant"
          className={cn(
            "h-10 justify-between bg-background px-3 font-normal",
            isActive &&
              "border-[#004B86] bg-[#004B86]/[0.07] font-semibold text-[#004B86] hover:bg-[#004B86]/[0.11] dark:border-[#62B5E5] dark:bg-[#62B5E5]/15 dark:text-[#62B5E5]",
            className,
          )}
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <Building2
              className={cn(
                "h-4 w-4 shrink-0",
                isActive
                  ? "text-[#004B86] dark:text-[#62B5E5]"
                  : "text-muted-foreground",
              )}
            />
            <span className="truncate">{displayText}</span>
          </span>
          <span className="ml-2 flex shrink-0 items-center gap-1">
            {isActive ? (
              <span
                role="button"
                tabIndex={0}
                title="Klantfilter wissen"
                aria-label="Klantfilter wissen"
                onClick={clearAll}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    clearAll();
                  }
                }}
                className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#004B86]/15 text-[#004B86] hover:bg-destructive hover:text-destructive-foreground dark:bg-[#62B5E5]/25 dark:text-[#62B5E5]"
              >
                <X className="h-3 w-3" />
              </span>
            ) : (
              <Badge
                variant="outline"
                className="h-5 px-1.5 text-[11px] font-normal text-muted-foreground"
              >
                {sortedCustomers.length}
              </Badge>
            )}
            <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(92vw,360px)] p-0" align="start">
        <Command>
          <CommandInput placeholder="Zoek klant…" />
          {isActive && (
            <div className="flex items-center justify-between border-b bg-muted/30 px-3 py-1.5 text-xs">
              <span className="font-medium text-[#004B86] dark:text-[#62B5E5]">
                {selectedCustomers.length} geselecteerd
              </span>
              <button
                type="button"
                onClick={() => onSelectionChange([])}
                className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="h-3 w-3" />
                Toon alle klanten
              </button>
            </div>
          )}
          <CommandList className="max-h-[300px]">
            <CommandEmpty>Geen klanten gevonden.</CommandEmpty>
            <CommandGroup>
              {sortedCustomers.map((customer) => {
                const customerKey = customer.id || customer.name;
                const checked = selectedCustomers.includes(customerKey);

                return (
                  <CommandItem
                    key={customerKey}
                    value={customer.name}
                    onSelect={() => handleCustomerToggle(customerKey)}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Checkbox checked={checked} className="pointer-events-none" />
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">{customer.name}</span>
                    </span>
                    {customer.count !== undefined && (
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {formatNumber(customer.count, 0)}
                      </span>
                    )}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
