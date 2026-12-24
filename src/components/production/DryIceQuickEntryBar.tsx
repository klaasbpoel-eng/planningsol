import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Minus,
  Plus,
  Zap,
} from "lucide-react";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { haptic } from "@/lib/haptic";
import { useIsMobile } from "@/hooks/use-mobile";
import { CustomerSelect } from "./CustomerSelect";
import { DateQuickPick } from "./DateQuickPick";
import {
  DRY_ICE_QUICK_QUANTITIES,
  buildDryIceOrderPayload,
  extractQuickCustomers,
  formatDryIceKgInput,
  generateDryIceOrderNumber,
  loadDryIceEntryPreferences,
  parseDryIceKgInput,
  resolveDefaultProductTypeId,
  resolvePackagingForQuantity,
  saveDryIceEntryPreferences,
  shouldKeepPackagingForQuantity,
  type DryIceOrderSummaryLike,
  type DryIcePackagingOptionLike,
} from "@/lib/dryIceQuickEntry";

interface DryIceQuickEntryBarProps {
  productTypes: { id: string; name: string }[];
  packagingOptions: DryIcePackagingOptionLike[];
  orders: DryIceOrderSummaryLike[];
  selectedLocationFilter?: "all" | "sol_emmen" | "sol_tilburg";
  onCreated: () => void;
  onOpenFullDialog?: () => void;
}

export function DryIceQuickEntryBar({
  productTypes,
  packagingOptions,
  orders,
  selectedLocationFilter = "all",
  onCreated,
  onOpenFullDialog,
}: DryIceQuickEntryBarProps) {
  const isMobile = useIsMobile();
  const kgInputRef = useRef<HTMLInputElement>(null);

  // Expanded by default on PC for immediate keyboard/mouse entry; collapsed pill on mobile
  const [expanded, setExpanded] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return window.innerWidth >= 768;
  });

  const savedPrefs = useMemo(() => loadDryIceEntryPreferences(), []);

  const [saving, setSaving] = useState(false);
  const [customerId, setCustomerId] = useState(savedPrefs.customerId || "");
  const [customerName, setCustomerName] = useState(savedPrefs.customerName || "");
  const [quantityInput, setQuantityInput] = useState(
    savedPrefs.quantityKg ? formatDryIceKgInput(savedPrefs.quantityKg) : "120"
  );
  const [productTypeId, setProductTypeId] = useState(savedPrefs.productTypeId || "");
  const [packagingId, setPackagingId] = useState(savedPrefs.packagingId || "");
  const [boxCountInput, setBoxCountInput] = useState("1");
  const [containerHasWheels, setContainerHasWheels] = useState<boolean | null>(null);
  const [scheduledDate, setScheduledDate] = useState<Date | undefined>(() => new Date());
  const [alreadyCompleted, setAlreadyCompleted] = useState(
    savedPrefs.alreadyCompleted ?? true
  );
  const lastSubmitRef = useRef<{ sig: string; at: number } | null>(null);
  const didAutoMatchInitialRef = useRef(false);
  const [location, setLocation] = useState<"sol_emmen" | "sol_tilburg">(
    selectedLocationFilter !== "all" ? selectedLocationFilter : "sol_emmen"
  );
  const [canSelectLocation, setCanSelectLocation] = useState(true);
  const [currentProfileId, setCurrentProfileId] = useState<string | null>(null);
  const [defaultProductTypeId, setDefaultProductTypeId] = useState("");

  useEffect(() => {
    const loadContext = async () => {
      try {
        const [{ data: authData }, defaultSetting] = await Promise.all([
          supabase.auth.getUser(),
          api.appSettings.getByKey("dry_ice_default_product_type_id"),
        ]);

        if (defaultSetting?.value) {
          setDefaultProductTypeId(defaultSetting.value);
        }

        const user = authData?.user;
        if (user) {
          const [profile, roleData] = await Promise.all([
            api.profiles.getByUserId(user.id),
            api.userRoles.get(user.id),
          ]);
          if (profile) {
            setCurrentProfileId(profile.id);
            const isAdmin = (roleData?.role || "user") === "admin";
            if (profile.production_location && !isAdmin) {
              setLocation(profile.production_location);
              setCanSelectLocation(false);
            } else if (selectedLocationFilter !== "all") {
              setLocation(selectedLocationFilter);
              setCanSelectLocation(isAdmin);
            } else if (profile.production_location) {
              setLocation(profile.production_location);
              setCanSelectLocation(true);
            } else {
              setCanSelectLocation(isAdmin);
            }
          }
        }
      } catch (err) {
        console.error("Failed loading quick entry context:", err);
      }
    };

    loadContext();
  }, []);

  useEffect(() => {
    if (canSelectLocation && selectedLocationFilter !== "all") {
      setLocation(selectedLocationFilter);
    }
  }, [selectedLocationFilter, canSelectLocation]);

  useEffect(() => {
    if (productTypes.length === 0) return;
    if (!productTypeId || !productTypes.some((pt) => pt.id === productTypeId)) {
      setProductTypeId(resolveDefaultProductTypeId(productTypes, defaultProductTypeId));
    }
  }, [productTypes, defaultProductTypeId, productTypeId]);

  // Auto-match initial saved/default quantity when packaging options load and no packaging is set yet
  useEffect(() => {
    if (didAutoMatchInitialRef.current || packagingOptions.length === 0) return;
    didAutoMatchInitialRef.current = true;
    const initialKg = parseDryIceKgInput(quantityInput);
    const match = resolvePackagingForQuantity(initialKg, packagingOptions);
    if (!packagingId && match) {
      setPackagingId(match.packagingId);
      setBoxCountInput(match.boxCount ? String(match.boxCount) : "1");
      setContainerHasWheels(match.defaultHasWheels);
    } else if (packagingId && containerHasWheels === null && match && match.packagingId === packagingId && match.defaultHasWheels !== null) {
      setContainerHasWheels(match.defaultHasWheels);
    }
  }, [packagingOptions, packagingId, quantityInput, containerHasWheels]);

  const quickCustomers = useMemo(() => extractQuickCustomers(orders, 5), [orders]);

  const selectedPackaging = packagingOptions.find((p) => p.id === packagingId);
  const isEpsPackaging = selectedPackaging?.name.toLowerCase().includes("eps") ?? false;
  const isKunststofContainer =
    selectedPackaging?.name.toLowerCase().includes("kunststof") ?? false;

  const parsedQuantityKg = parseDryIceKgInput(quantityInput);
  const parsedBoxCount = Math.max(1, parseInt(boxCountInput, 10) || 1);

  const syncPackagingForQuantity = (kg: number | null) => {
    const match = resolvePackagingForQuantity(kg, packagingOptions);
    if (match) {
      setPackagingId(match.packagingId);
      setBoxCountInput(match.boxCount ? String(match.boxCount) : "1");
      setContainerHasWheels(match.defaultHasWheels);
      return;
    }
    const currentPkg = packagingOptions.find((p) => p.id === packagingId);
    if (currentPkg && !shouldKeepPackagingForQuantity(kg, currentPkg)) {
      setPackagingId("");
      setBoxCountInput("1");
      setContainerHasWheels(null);
    }
  };

  const applyQuantityInput = (rawValue: string) => {
    setQuantityInput(rawValue);
    syncPackagingForQuantity(parseDryIceKgInput(rawValue));
  };

  const adjustQuantity = (delta: number) => {
    haptic("light");
    const base = parsedQuantityKg ?? 0;
    const next = Math.max(1, Math.round((base + delta) * 100) / 100);
    applyQuantityInput(formatDryIceKgInput(next));
  };

  const applyQuickCustomer = (preset: (typeof quickCustomers)[number]) => {
    haptic("light");
    setCustomerId(preset.customerId);
    setCustomerName(preset.customerName);
    if (
      preset.lastProductTypeId &&
      productTypes.some((pt) => pt.id === preset.lastProductTypeId)
    ) {
      setProductTypeId(preset.lastProductTypeId);
    }
    if (preset.lastQuantityKg > 0) {
      setQuantityInput(formatDryIceKgInput(preset.lastQuantityKg));
    }
    const hasValidPresetPackaging =
      preset.lastPackagingId &&
      packagingOptions.some((pkg) => pkg.id === preset.lastPackagingId);
    const match = resolvePackagingForQuantity(
      preset.lastQuantityKg > 0 ? preset.lastQuantityKg : parsedQuantityKg,
      packagingOptions
    );
    if (hasValidPresetPackaging) {
      setPackagingId(preset.lastPackagingId!);
      setContainerHasWheels(
        match && match.packagingId === preset.lastPackagingId ? match.defaultHasWheels : null
      );
      if (match && match.packagingId === preset.lastPackagingId && match.boxCount) {
        setBoxCountInput(String(match.boxCount));
      }
    } else if (match) {
      setPackagingId(match.packagingId);
      setBoxCountInput(match.boxCount ? String(match.boxCount) : "1");
      setContainerHasWheels(match.defaultHasWheels);
    }
    setTimeout(() => {
      kgInputRef.current?.focus();
      kgInputRef.current?.select();
    }, 30);
  };

  const handleDateChange = (nextDate: Date | undefined) => {
    setScheduledDate(nextDate);
    if (nextDate) {
      const todayEnd = new Date();
      todayEnd.setHours(23, 59, 59, 999);
      if (nextDate.getTime() > todayEnd.getTime()) {
        setAlreadyCompleted(false);
      }
    }
  };

  const handleQuickSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (saving) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      toast.error("Geen internetverbinding — droogijsvolume kan nu niet worden opgeslagen.");
      return;
    }
    if (!currentProfileId) {
      toast.error("Kon je gebruikersprofiel niet vinden. Probeer opnieuw in te loggen.");
      return;
    }
    if (!customerName.trim()) {
      toast.error("Selecteer eerst een klant");
      return;
    }
    if (!parsedQuantityKg) {
      toast.error("Vul een geldig gewicht in (kg)");
      kgInputRef.current?.focus();
      return;
    }
    if (!productTypeId) {
      toast.error("Selecteer een producttype");
      return;
    }
    if (!scheduledDate) {
      toast.error("Selecteer een datum");
      return;
    }
    if (isKunststofContainer && containerHasWheels === null) {
      toast.error("Kies met of zonder wielen voor de kunststof container");
      return;
    }

    const submitSig = `${customerId}|${parsedQuantityKg}|${productTypeId}|${format(scheduledDate, "yyyy-MM-dd")}|${alreadyCompleted}`;
    if (lastSubmitRef.current && lastSubmitRef.current.sig === submitSig && Date.now() - lastSubmitRef.current.at < 10_000) {
      toast.error("Deze exacte invoer is zojuist al opgeslagen. Pas het volume of de klant aan voor een volgende regel.");
      return;
    }

    setSaving(true);
    try {
      const payload = buildDryIceOrderPayload({
        orderNumber: generateDryIceOrderNumber(),
        customerId: customerId || null,
        customerName,
        quantityKg: parsedQuantityKg,
        productTypeId,
        packagingId: packagingId || null,
        packagingName: selectedPackaging?.name,
        boxCount: parsedBoxCount,
        containerHasWheels,
        scheduledDate,
        createdBy: currentProfileId,
        alreadyCompleted,
        location,
      });

      const created = await api.dryIceOrders.create(payload);
      if (!created) throw new Error("Aanmaken mislukt");

      lastSubmitRef.current = { sig: submitSig, at: Date.now() };
      saveDryIceEntryPreferences({
        customerId,
        customerName,
        quantityKg: parsedQuantityKg,
        productTypeId,
        packagingId,
        alreadyCompleted,
      });

      haptic("medium");
      const typeLabel =
        productTypes.find((pt) => pt.id === productTypeId)?.name || "droogijs";
      toast.success(
        `${formatDryIceKgInput(parsedQuantityKg)} kg ${typeLabel} ${alreadyCompleted ? "opgeslagen als voltooid" : "ingepland"} voor ${customerName}`
      );
      onCreated();
      // Keep cursor ready on the volume field for fast consecutive entry
      setTimeout(() => {
        kgInputRef.current?.focus();
        kgInputRef.current?.select();
      }, 40);
    } catch (error) {
      console.error("Quick save dry ice order failed:", error);
      toast.error("Opslaan van droogijsvolume mislukt. Controleer de verbinding en probeer opnieuw.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="glass-card border-dryice/30 bg-dryice/[0.03]">
      <CardContent className="p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex items-center gap-2 text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-dryice/15 text-dryice">
              <Zap className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <span className="text-sm font-semibold text-foreground">
                Snelle volume-invoer
              </span>
              <span className="hidden sm:inline text-xs text-muted-foreground ml-2">
                Direct registreren zonder dialoogvenster — druk op Enter om op te slaan
              </span>
            </div>
            {expanded ? (
              <ChevronUp className="h-4 w-4 text-muted-foreground ml-1" />
            ) : (
              <ChevronDown className="h-4 w-4 text-muted-foreground ml-1" />
            )}
          </button>

          {onOpenFullDialog && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-xs text-muted-foreground hover:text-foreground h-8"
              onClick={onOpenFullDialog}
            >
              Uitgebreid / herhaling...
            </Button>
          )}
        </div>

        {expanded && (
          <form onSubmit={handleQuickSave} className="mt-3 space-y-3">
            {/* Quick customer chips */}
            {quickCustomers.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground mr-1">
                  Veelgebruikt:
                </span>
                {quickCustomers.map((preset) => {
                  const active = customerId === preset.customerId;
                  return (
                    <button
                      key={preset.customerId}
                      type="button"
                      onClick={() => applyQuickCustomer(preset)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border transition-all active:scale-95",
                        active
                          ? "bg-primary text-primary-foreground border-primary shadow-sm"
                          : "bg-background/80 text-foreground border-border hover:bg-accent"
                      )}
                      title={`Laatste volume: ${preset.lastQuantityKg} kg`}
                    >
                      <span className="truncate max-w-[140px]">{preset.customerName}</span>
                      <span
                        className={cn(
                          "text-[10px]",
                          active ? "text-primary-foreground/80" : "text-muted-foreground"
                        )}
                      >
                        {preset.lastQuantityKg} kg
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Primary desktop row / mobile stack */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              {/* Customer */}
              <div className="md:col-span-3 space-y-1">
                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  Klant
                </Label>
                <CustomerSelect
                  value={customerId}
                  onValueChange={(id, name) => {
                    setCustomerId(id);
                    setCustomerName(name);
                  }}
                  location={location}
                />
              </div>

              {/* Quantity kg with stepper */}
              <div className="md:col-span-3 space-y-1">
                <Label
                  htmlFor="quick-dry-ice-kg"
                  className="text-[11px] uppercase tracking-wider text-muted-foreground"
                >
                  Hoeveelheid (kg)
                </Label>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-10 w-10 shrink-0"
                    onClick={() => adjustQuantity(-5)}
                    aria-label="5 kg minder"
                  >
                    <Minus className="h-4 w-4" />
                  </Button>
                  <div className="relative flex-1 min-w-[82px]">
                    <Input
                      id="quick-dry-ice-kg"
                      ref={kgInputRef}
                      type="text"
                      inputMode="decimal"
                      value={quantityInput}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => applyQuantityInput(e.target.value)}
                      placeholder="kg"
                      className="h-10 pr-8 text-center font-semibold text-base bg-background"
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-medium">
                      kg
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-10 w-10 shrink-0"
                    onClick={() => adjustQuantity(5)}
                    aria-label="5 kg meer"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* Product type */}
              <div className="md:col-span-2 space-y-1">
                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  Type
                </Label>
                <Select value={productTypeId} onValueChange={setProductTypeId}>
                  <SelectTrigger className="h-10 bg-background">
                    <SelectValue placeholder="Producttype" />
                  </SelectTrigger>
                  <SelectContent>
                    {productTypes.map((pt) => (
                      <SelectItem key={pt.id} value={pt.id}>
                        {pt.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Packaging */}
              <div className="md:col-span-2 space-y-1">
                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  Verpakking
                </Label>
                <Select
                  value={packagingId || "none"}
                  onValueChange={(val) => {
                    const nextId = val === "none" ? "" : val;
                    setPackagingId(nextId);
                    const nextName =
                      packagingOptions.find((p) => p.id === nextId)?.name.toLowerCase() ||
                      "";
                    if (!nextName.includes("eps")) setBoxCountInput("1");
                    if (!nextName.includes("kunststof")) setContainerHasWheels(null);
                  }}
                >
                  <SelectTrigger className="h-10 bg-background">
                    <SelectValue placeholder="Geen" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Geen</SelectItem>
                    {packagingOptions.map((pkg) => (
                      <SelectItem key={pkg.id} value={pkg.id}>
                        {pkg.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Submit button */}
              <div className="md:col-span-2">
                <Button
                  type="submit"
                  variant="dryice"
                  disabled={
                    saving ||
                    !customerId ||
                    !parsedQuantityKg ||
                    !productTypeId ||
                    !scheduledDate ||
                    (isKunststofContainer && containerHasWheels === null)
                  }
                  className="w-full h-11 md:h-10 font-semibold"
                >
                  <Check className="h-4 w-4 mr-1.5" aria-hidden="true" />
                  {saving ? "Opslaan..." : alreadyCompleted ? "Opslaan" : "Plannen"}
                </Button>
              </div>
            </div>

            {/* Quick kg presets + Date + Status + conditional packaging details */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-1 border-t border-border/50">
              {/* Kg presets */}
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground shrink-0 mr-0.5">
                  Snel (kg):
                </span>
                {DRY_ICE_QUICK_QUANTITIES.map((kg) => {
                  const isActive = parsedQuantityKg === kg;
                  return (
                    <button
                      key={kg}
                      type="button"
                      onClick={() => {
                        haptic("light");
                        applyQuantityInput(String(kg));
                      }}
                      className={cn(
                        "h-11 md:h-8 min-w-[2.75rem] rounded-md px-2 text-xs font-semibold border transition-all shrink-0 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isActive
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-background text-foreground border-border hover:bg-accent"
                      )}
                    >
                      {kg}
                    </button>
                  );
                })}
              </div>

              {/* Conditional EPS / Container + Date + Status */}
              <div className="flex flex-wrap items-center gap-2">
                {isEpsPackaging && (
                  <div className="flex items-center gap-1.5">
                    <Label className="text-xs text-muted-foreground">Dozen:</Label>
                    <Input
                      type="text"
                      inputMode="numeric"
                      value={boxCountInput}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setBoxCountInput(e.target.value)}
                      className="h-8 w-14 text-center text-xs font-semibold bg-background"
                    />
                  </div>
                )}

                {isKunststofContainer && (
                  <div className="flex rounded-md border overflow-hidden h-8">
                    <button
                      type="button"
                      onClick={() => setContainerHasWheels(true)}
                      className={cn(
                        "px-2.5 text-xs font-medium",
                        containerHasWheels === true
                          ? "bg-primary text-primary-foreground"
                          : "bg-background hover:bg-accent"
                      )}
                    >
                      Wielen
                    </button>
                    <button
                      type="button"
                      onClick={() => setContainerHasWheels(false)}
                      className={cn(
                        "px-2.5 text-xs font-medium border-l",
                        containerHasWheels === false
                          ? "bg-primary text-primary-foreground"
                          : "bg-background hover:bg-accent"
                      )}
                    >
                      Zonder
                    </button>
                  </div>
                )}

                <DateQuickPick value={scheduledDate} onChange={handleDateChange} />

                {isMobile ? (
                  <Input
                    type="date"
                    value={scheduledDate ? format(scheduledDate, "yyyy-MM-dd") : ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      handleDateChange(val ? new Date(val + "T00:00:00") : undefined);
                    }}
                    className="h-11 md:h-8 w-auto text-xs bg-background"
                  />
                ) : (
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 px-2.5 text-xs font-normal bg-background"
                      >
                        <CalendarDays className="h-3.5 w-3.5 mr-1.5" />
                        {scheduledDate
                          ? format(scheduledDate, "d MMM", { locale: nl })
                          : "Datum"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      className="w-auto p-0 bg-background border shadow-lg z-50"
                      align="end"
                    >
                      <Calendar
                        mode="single"
                        selected={scheduledDate}
                        onSelect={handleDateChange}
                        locale={nl}
                        initialFocus
                        className="p-3 pointer-events-auto"
                      />
                    </PopoverContent>
                  </Popover>
                )}

                {/* Status quick toggle: Voltooid vs Gepland */}
                <div className="flex rounded-md border overflow-hidden h-11 md:h-8">
                  <button
                    type="button"
                    onClick={() => setAlreadyCompleted(true)}
                    className={cn(
                      "px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      alreadyCompleted
                        ? "bg-emerald-600 text-white"
                        : "bg-background text-muted-foreground hover:bg-accent"
                    )}
                  >
                    Voltooid
                  </button>
                  <button
                    type="button"
                    onClick={() => setAlreadyCompleted(false)}
                    className={cn(
                      "px-2.5 text-xs font-medium border-l transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      !alreadyCompleted
                        ? "bg-primary text-primary-foreground"
                        : "bg-background text-muted-foreground hover:bg-accent"
                    )}
                  >
                    Gepland
                  </button>
                </div>

                {canSelectLocation && (
                  <div className="flex rounded-md border overflow-hidden h-11 md:h-8">
                    <button
                      type="button"
                      onClick={() => setLocation("sol_emmen")}
                      className={cn(
                        "px-2 text-xs font-medium",
                        location === "sol_emmen"
                          ? "bg-primary text-primary-foreground"
                          : "bg-background text-muted-foreground hover:bg-accent"
                      )}
                    >
                      Emmen
                    </button>
                    <button
                      type="button"
                      onClick={() => setLocation("sol_tilburg")}
                      className={cn(
                        "px-2 text-xs font-medium border-l",
                        location === "sol_tilburg"
                          ? "bg-primary text-primary-foreground"
                          : "bg-background text-muted-foreground hover:bg-accent"
                      )}
                    >
                      Tilburg
                    </button>
                  </div>
                )}
              </div>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
