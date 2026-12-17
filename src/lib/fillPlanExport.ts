import * as XLSX from "xlsx";
import {
  DEFAULT_ITALY_PRODUCTS_CONFIG,
  isItalyOrderedProduct,
  type ItalyProductsConfig,
} from "./fillPlanItaly";
import {
  fillRackSize,
  type FillPlanDay,
  type FillPlanDayProductItem,
  type FillPlanItem,
  type StockSubstitutionUsage,
} from "./fillPlanning";
import {
  dayRangeLabel,
  fillRackCount,
  fillWorkGroupOf,
  shortageAfterDemand,
  summarizeByUnit,
  summarizeLocations,
} from "./fillPlanPresentation";

export function buildFillWorkbook(
  days: FillPlanDay[],
  products: FillPlanItem[],
  metadata: Record<string, string | number>,
  italyConfig: ItalyProductsConfig = DEFAULT_ITALY_PRODUCTS_CONFIG,
  substitutions: StockSubstitutionUsage[] = [],
) {
  const workbook = XLSX.utils.book_new();
  const summary = days.map((day) => {
    const totals = summarizeByUnit(day.items, (i) => i.suggestedFill);
    return {
      Datum: day.date,
      Dag: day.dayLabel,
      "Te vullen cilinders": totals.cylinders,
      "Te vullen bundels": totals.bundles,
    };
  });
  const info = XLSX.utils.aoa_to_sheet([
    ["Vulplanning", dayRangeLabel(days)],
    ...Object.entries(metadata),
    [
      "Interpretatie",
      "Voorspelling op basis van historische afname, geen bevestigde orders",
    ],
    [
      "Vulrekken & 300 bar",
      "Losse 50 L cilinders van Zuurstof, Weldmix, Stikstof en Argon (200 en 300 bar), 10 L Zuurstof Medicinaal Gasv. SOL én 5 L Zuurstof omhoog afgerond op volle rekken van 16; 2 L 300 bar op volle rekken van 60. Alle 300 bar cilinders en pakketten worden uitsluitend in Emmen gevuld; de aanvulbehoefte vanuit Tilburgs voorraad en klantafname wordt op de vaste ritdagen woensdag en vrijdag bij Emmen meegeteld. Overige cilinders, speciaalgassen, dewars en bundels op exact stuksaantal.",
    ],
    [],
  ]);
  XLSX.utils.sheet_add_json(
    info,
    summary.length ? summary : [{ Melding: "Geen dagen in selectie" }],
    { origin: -1 },
  );
  info["!cols"] = [{ wch: 28 }, { wch: 65 }, { wch: 23 }, { wch: 23 }];
  XLSX.utils.book_append_sheet(workbook, info, "Samenvatting");
  const groupLabel = (item: FillPlanDayProductItem) => {
    const key = fillWorkGroupOf(item);
    if (key === "racks") return `Vulrek (×${fillRackSize(item) ?? 16})`;
    return key === "bundles" ? "Bundels & vloeibaar" : "Losse cilinders";
  };
  const rows = days.flatMap((day) =>
    day.items.map((item) => {
      const racks = fillRackCount(item, item.suggestedFill);
      return {
        Datum: day.date,
        Werkgroep: groupLabel(item),
        Product: item.product,
        Verpakking: item.packageType,
        Locatie: item.location,
        "Capaciteit (L)": item.displayCapacityLiters,
        "Doorlooptijd (werkdagen)": item.leadTimeDays ?? 0,
        "Actuele voorraad": item.currentStock,
        ...(item.tilburgStartStock !== undefined
          ? { "Voorraad Tilburg": item.tilburgStartStock }
          : {}),
        "Verwachte beginvoorraad": item.projectedStockBefore,
        ...(item.inProductionBefore
          ? { "Reeds in productie": item.inProductionBefore }
          : {}),
        "Verwachte vraag": item.expectedDemand,
        "Vooruitvraag (doorlooptijd)": item.leadTimeDemand ?? 0,
        "Waarvan rit Tilburg": item.tilburgTransport || 0,
        Bufferdoel: item.safetyTarget,
        Tekort: shortageAfterDemand(item),
        Vulrekken: racks > 0 ? racks : "",
        "Te vullen": item.suggestedFill,
        Eenheid: item.isBundle ? "bundels" : "cilinders",
        "Extern besteld": isItalyOrderedProduct(item.product, italyConfig)
          ? "Ja"
          : "Nee",
      };
    }),
  );
  const daily = XLSX.utils.json_to_sheet(
    rows.length
      ? rows
      : [{ Melding: "Geen vuladvies nodig voor deze selectie" }],
  );
  daily["!cols"] = [
    { wch: 14 },
    { wch: 65 },
    { wch: 38 },
    ...Array.from({ length: 11 }, () => ({ wch: 23 })),
  ];
  XLSX.utils.book_append_sheet(workbook, daily, "Dagplanning");
  const locationRows = days.flatMap((day) =>
    summarizeLocations(products, day.date).map((row) => ({
      Datum: day.date,
      Vestiging: row.location,
      "Beginvoorraad cilinders": row.stock.cylinders,
      "Beginvoorraad bundels": row.stock.bundles,
      "Verwachte vraag cilinders": row.demand.cylinders,
      "Verwachte vraag bundels": row.demand.bundles,
      "Waarvan rit Tilburg cilinders": row.tilburgTransport.cylinders,
      "Waarvan rit Tilburg bundels": row.tilburgTransport.bundles,
      "Te vullen cilinders": row.fill.cylinders,
      "Te vullen bundels": row.fill.bundles,
      "Producten met vuladvies": row.productsToFill,
    })),
  );
  const locationSheet = XLSX.utils.json_to_sheet(
    locationRows.length
      ? locationRows
      : [{ Melding: "Geen vestigingen in selectie" }],
  );
  locationSheet["!cols"] = [
    { wch: 14 },
    { wch: 16 },
    ...Array.from({ length: 7 }, () => ({ wch: 26 })),
  ];
  XLSX.utils.book_append_sheet(workbook, locationSheet, "Per vestiging");
  const selectedDates = new Set(days.map((d) => d.date));
  const matrix = products.map((item) => {
    const row: Record<string, string | number> = {
      Product: item.product,
      Verpakking: item.packageType,
      Locatie: item.location,
      "Capaciteit (L)": item.displayCapacityLiters,
      "Doorlooptijd (werkdagen)": item.leadTimeDays ?? 0,
      "Actuele voorraad": item.startStock,
      ...(item.tilburgStartStock !== undefined
        ? { "Voorraad Tilburg": item.tilburgStartStock }
        : {}),
      Eenheid: item.isBundle ? "bundels" : "cilinders",
      "Extern besteld": isItalyOrderedProduct(item.product, italyConfig)
        ? "Ja"
        : "Nee",
    };
    let fill = 0,
      demand = 0,
      tilburg = 0;
    item.perDay
      .filter((d) => selectedDates.has(d.date))
      .forEach((day) => {
        row[`${day.date} vullen`] = day.suggestedFill;
        row[`${day.date} vraag`] = day.expectedDemand;
        if ((day.tilburgTransport ?? 0) > 0) {
          row[`${day.date} rit Tilburg`] = day.tilburgTransport!;
        }
        fill += day.suggestedFill;
        demand += day.expectedDemand;
        tilburg += day.tilburgTransport ?? 0;
      });
    row["Totaal vullen"] = fill;
    row["Totaal vraag"] = demand;
    row["Waarvan rit Tilburg (wo/vr)"] = tilburg;
    return row;
  });
  const productSheet = XLSX.utils.json_to_sheet(
    matrix.length ? matrix : [{ Melding: "Geen producten in selectie" }],
  );
  productSheet["!cols"] = [
    { wch: 65 },
    { wch: 38 },
    ...Array.from({ length: 35 }, () => ({ wch: 22 })),
  ];
  XLSX.utils.book_append_sheet(workbook, productSheet, "Per product");
  if (substitutions.length > 0) {
    const subRows = substitutions.flatMap((sub) =>
      sub.sources.map((src) => ({
        Locatie: sub.location,
        Doelproduct: sub.targetProduct,
        Verpakking: sub.targetPackageType,
        "Capaciteit (L)": sub.displayCapacityLiters,
        "Actuele voorraad doel": sub.targetCurrentStock,
        "Ingezet uit vrije voorraad": src.usedQuantity,
        "Uitwisselbaar product": src.product,
        "Actuele voorraad uitwisselbaar": src.currentStock,
        "Vrije voorraad": src.freeStock,
        "Nog te vullen": sub.remainingFill,
      })),
    );
    const subSheet = XLSX.utils.json_to_sheet(subRows);
    subSheet["!cols"] = [
      { wch: 12 },
      { wch: 36 },
      { wch: 28 },
      { wch: 16 },
      { wch: 22 },
      { wch: 24 },
      { wch: 36 },
      { wch: 26 },
      { wch: 18 },
      { wch: 16 },
    ];
    XLSX.utils.book_append_sheet(workbook, subSheet, "Uitwisselbare voorraad");
  }
  return workbook;
}
