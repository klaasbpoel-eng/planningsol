import { useMemo, useState } from "react";
import { ChevronsUpDown, RotateCcw, Ruler, X } from "lucide-react";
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
  CommandSeparator,
} from "@/components/ui/command";
import { cn, formatNumber } from "@/lib/utils";

export interface CylinderSizeFilterOption {
  id: string;
  name: string;
  capacity_liters: number | null;
  count?: number;
}

interface CylinderSizeMultiSelectProps {
  cylinderSizes: CylinderSizeFilterOption[];
  selectedCylinderSizes: string[];
  onSelectionChange: (selected: string[]) => void;
  placeholder?: string;
  className?: string;
}

const getCapacityGroup = (capacity: number | null): string => {
  if (capacity === null || !Number.isFinite(capacity)) return "Overig";
  if (capacity <= 10) return "Klein (≤ 10 L)";
  if (capacity <= 50) return "Middel (11–50 L)";
  if (capacity <= 100) return "Groot (51–100 L)";
  return "Bundels & tanks (> 100 L)";
};

const GROUP_ORDER = [
  "Klein (≤ 10 L)",
  "Middel (11–50 L)",
  "Groot (51–100 L)",
  "Bundels & tanks (> 100 L)",
  "Overig",
];

export function CylinderSizeMultiSelect({
  cylinderSizes,
  selectedCylinderSizes,
  onSelectionChange,
  placeholder = "Alle groottes (cilinders & bundels)",
  className = "",
}: CylinderSizeMultiSelectProps) {
  const [open, setOpen] = useState(false);

  const groupedCylinderSizes = useMemo(
    () =>
      GROUP_ORDER.map((groupName) => ({
        name: groupName,
        sizes: cylinderSizes
          .filter((cs) => getCapacityGroup(cs.capacity_liters) === groupName)
          .sort(
            (a, b) =>
              (a.capacity_liters ?? 99999) - (b.capacity_liters ?? 99999) ||
              a.name.localeCompare(b.name, "nl"),
          ),
      })).filter((group) => group.sizes.length > 0),
    [cylinderSizes],
  );

  const isActive = selectedCylinderSizes.length > 0;

  const displayText = useMemo(() => {
    if (!isActive) return placeholder;
    if (selectedCylinderSizes.length <= 2) {
      return selectedCylinderSizes
        .map(
          (val) =>
            cylinderSizes.find((cs) => cs.name === val)?.name || val,
        )
        .join(", ");
    }
    return `${selectedCylinderSizes.length} groottes gekozen`;
  }, [cylinderSizes, isActive, placeholder, selectedCylinderSizes]);

  const handleGroupSelect = (groupNames: string[]) => {
    const allSelected = groupNames.every((n) =>
      selectedCylinderSizes.includes(n),
    );
    if (allSelected) {
      onSelectionChange(
        selectedCylinderSizes.filter((n) => !groupNames.includes(n)),
      );
    } else {
      const next = [...selectedCylinderSizes];
      for (const n of groupNames) {
        if (!next.includes(n)) next.push(n);
      }
      onSelectionChange(next);
    }
  };

  const handleSizeSelect = (sizeName: string) => {
    if (selectedCylinderSizes.includes(sizeName)) {
      onSelectionChange(selectedCylinderSizes.filter((n) => n !== sizeName));
    } else {
      onSelectionChange([...selectedCylinderSizes, sizeName]);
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
          aria-label="Filter op cilindergrootte"
          className={cn(
            "h-10 justify-between bg-background px-3 font-normal",
            isActive &&
              "border-[#004B86] bg-[#004B86]/[0.07] font-semibold text-[#004B86] hover:bg-[#004B86]/[0.11] dark:border-[#62B5E5] dark:bg-[#62B5E5]/15 dark:text-[#62B5E5]",
            className,
          )}
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <Ruler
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
                title="Groottefilter wissen"
                aria-label="Groottefilter wissen"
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
                {cylinderSizes.length}
              </Badge>
            )}
            <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(92vw,320px)] p-0" align="start">
        <Command>
          <CommandInput placeholder="Zoek inhoud (bv. 2L, 10L, 50L)…" />
          {isActive && (
            <div className="flex items-center justify-between border-b bg-muted/30 px-3 py-1.5 text-xs">
              <span className="font-medium text-[#004B86] dark:text-[#62B5E5]">
                {selectedCylinderSizes.length} geselecteerd
              </span>
              <button
                type="button"
                onClick={() => onSelectionChange([])}
                className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="h-3 w-3" />
                Toon alle groottes
              </button>
            </div>
          )}
          <CommandList className="max-h-[300px]">
            <CommandEmpty>Geen cilindergroottes gevonden.</CommandEmpty>
            <CommandGroup>
              {groupedCylinderSizes.map((group, idx) => {
                const groupNames = group.sizes.map((cs) => cs.name);
                const allGroupSelected = groupNames.every((name) =>
                  selectedCylinderSizes.includes(name),
                );
                const selectedInGroup = groupNames.filter((name) =>
                  selectedCylinderSizes.includes(name),
                ).length;

                return (
                  <div key={group.name}>
                    {idx > 0 && <CommandSeparator />}
                    <CommandItem
                      value={`groep ${group.name}`}
                      onSelect={() => handleGroupSelect(groupNames)}
                      className="text-xs font-semibold text-muted-foreground"
                    >
                      <Checkbox
                        checked={allGroupSelected}
                        className="mr-2 pointer-events-none"
                      />
                      <span className="flex-1">{group.name}</span>
                      {selectedInGroup > 0 && (
                        <Badge
                          variant="secondary"
                          className="ml-2 px-1.5 py-0 text-[11px]"
                        >
                          {selectedInGroup}/{groupNames.length}
                        </Badge>
                      )}
                    </CommandItem>
                    {group.sizes.map((size) => (
                      <CommandItem
                        key={size.id}
                        value={size.name}
                        onSelect={() => handleSizeSelect(size.name)}
                        className="flex items-center justify-between pl-6"
                      >
                        <span className="flex items-center gap-2">
                          <Checkbox
                            checked={selectedCylinderSizes.includes(size.name)}
                            className="pointer-events-none"
                          />
                          <span>{size.name}</span>
                        </span>
                        {size.count !== undefined && (
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {formatNumber(size.count, 0)}
                          </span>
                        )}
                      </CommandItem>
                    ))}
                  </div>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
