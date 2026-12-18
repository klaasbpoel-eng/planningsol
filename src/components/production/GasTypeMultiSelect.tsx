import { useMemo, useState } from "react";
import { ChevronsUpDown, Cylinder, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn, formatNumber } from "@/lib/utils";

export interface GasTypeFilterOption {
  id: string;
  name: string;
  color: string;
  count?: number;
}

interface GasTypeMultiSelectProps {
  gasTypes: GasTypeFilterOption[];
  selectedGasTypes: string[];
  onSelectionChange: (selected: string[]) => void;
  placeholder?: string;
  className?: string;
}

export function GasTypeMultiSelect({
  gasTypes,
  selectedGasTypes,
  onSelectionChange,
  placeholder = "Alle producten / gastypes",
  className = "",
}: GasTypeMultiSelectProps) {
  const [open, setOpen] = useState(false);

  const sortedGasTypes = useMemo(() => {
    return [...gasTypes].sort((a, b) => {
      const diff = (b.count ?? 0) - (a.count ?? 0);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name, "nl");
    });
  }, [gasTypes]);

  const isActive = selectedGasTypes.length > 0;

  const displayText = useMemo(() => {
    if (!isActive) return placeholder;
    if (selectedGasTypes.length === 1) {
      return (
        gasTypes.find((g) => g.id === selectedGasTypes[0])?.name ||
        selectedGasTypes[0]
      );
    }
    return `${selectedGasTypes.length} producten gekozen`;
  }, [gasTypes, isActive, placeholder, selectedGasTypes]);

  const toggleItem = (id: string) => {
    if (selectedGasTypes.includes(id)) {
      onSelectionChange(selectedGasTypes.filter((x) => x !== id));
    } else {
      onSelectionChange([...selectedGasTypes, id]);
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
          aria-label="Filter op product of gastype"
          className={cn(
            "h-10 justify-between bg-background px-3 font-normal",
            isActive &&
              "border-[#004B86] bg-[#004B86]/[0.07] font-semibold text-[#004B86] hover:bg-[#004B86]/[0.11] dark:border-[#62B5E5] dark:bg-[#62B5E5]/15 dark:text-[#62B5E5]",
            className,
          )}
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <Cylinder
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
                title="Productfilter wissen"
                aria-label="Productfilter wissen"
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
                {sortedGasTypes.length}
              </Badge>
            )}
            <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[min(92vw,360px)] p-0"
        align="start"
      >
        <Command>
          <CommandInput placeholder="Zoek product of gastype…" />
          {isActive && (
            <div className="flex items-center justify-between border-b bg-muted/30 px-3 py-1.5 text-xs">
              <span className="font-medium text-[#004B86] dark:text-[#62B5E5]">
                {selectedGasTypes.length} geselecteerd
              </span>
              <button
                type="button"
                onClick={() => onSelectionChange([])}
                className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="h-3 w-3" />
                Toon alle producten
              </button>
            </div>
          )}
          <CommandList className="max-h-[300px]">
            <CommandEmpty>Geen producten gevonden.</CommandEmpty>
            <CommandGroup>
              {sortedGasTypes.map((gasType) => {
                const checked = selectedGasTypes.includes(gasType.id);
                return (
                  <CommandItem
                    key={gasType.id}
                    value={gasType.name}
                    onSelect={() => toggleItem(gasType.id)}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Checkbox checked={checked} className="pointer-events-none" />
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                        style={{ backgroundColor: gasType.color }}
                      />
                      <span className="truncate">{gasType.name}</span>
                    </span>
                    {gasType.count !== undefined && (
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {formatNumber(gasType.count, 0)}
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
