import * as XLSX from "xlsx";
import type { FillPlanDay, FillPlanItem } from "./fillPlanning";
import {
  dayRangeLabel,
  shortageAfterDemand,
  summarizeByUnit,
  summarizeLocations,
} from "./fillPlanPresentation";

export function buildFillWorkbook(
  days: FillPlanDay[],
  products: FillPlanItem[],
  metadata: Record<string, string | number>,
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
    ["Vulrekken", "Cilinderadvies per product en vestiging omhoog afgerond op volle rekken van 16; extra voorraad telt mee voor volgende dagen. Bundels niet afgerond op vulrekken."],
    [],
  ]);
  XLSX.utils.sheet_add_json(
    info,
    summary.length ? summary : [{ Melding: "Geen dagen in selectie" }],
    { origin: -1 },
  );
  info["!cols"] = [{ wch: 28 }, { wch: 65 }, { wch: 23 }, { wch: 23 }];
  XLSX.utils.book_append_sheet(workbook, info, "Samenvatting");
  const rows = days.flatMap((day) =>
    day.items.map((item) => ({
      Datum: day.date,
      Product: item.product,
      Verpakking: item.packageType,
      Locatie: item.location,
      "Capaciteit (L)": item.displayCapacityLiters,
      "Verwachte beginvoorraad": item.projectedStockBefore,
      "Verwachte vraag": item.expectedDemand,
      Bufferdoel: item.safetyTarget,
      Tekort: shortageAfterDemand(item),
      "Te vullen": item.suggestedFill,
      Eenheid: item.isBundle ? "bundels" : "cilinders",
    })),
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
    ...Array.from({ length: 8 }, () => ({ wch: 23 })),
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
      Startvoorraad: item.startStock,
      Eenheid: item.isBundle ? "bundels" : "cilinders",
    };
    let fill = 0,
      demand = 0;
    item.perDay
      .filter((d) => selectedDates.has(d.date))
      .forEach((day) => {
        row[`${day.date} vullen`] = day.suggestedFill;
        row[`${day.date} vraag`] = day.expectedDemand;
        fill += day.suggestedFill;
        demand += day.expectedDemand;
      });
    row["Totaal vullen"] = fill;
    row["Totaal vraag"] = demand;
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
  return workbook;
}
