import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { SolReport, SOL, fmt, fmtDate, safe } from "@/lib/pdf/solPdfTheme";

type PlaceType = "permanent" | "temporary" | "crossdock";

interface Place {
  id: string;
  location: string;
  name: string;
  code: string | null;
  place_type: PlaceType;
  max_residence_hours: number | null;
  pgs_guideline: string;
  description: string | null;
  notes: string | null;
}

interface SubstanceRow {
  id: string;
  storage_place_id: string | null;
  location: string;
  pgs_guideline: string;
  max_allowed_kg: number;
  current_stock_kg: number;
  un_number: string | null;
  gevi_number: string | null;
  hazard_symbols: string[];
  storage_class: string | null;
  notes: string | null;
  gas_type_name: string;
}

interface TankRow {
  id: string;
  storage_place_id: string | null;
  location: string;
  tank_name: string;
  tank_number: string | null;
  capacity_kg: number;
  current_level_kg: number;
  pgs_guideline: string;
  un_number: string | null;
  hazard_symbols: string[];
  gas_type_name: string;
}

const LOC_LABEL: Record<string, string> = { sol_emmen: "Emmen", sol_tilburg: "Tilburg" };
const TYPE_LABEL: Record<PlaceType, string> = { permanent: "Vast", temporary: "Tijdelijk/incidenteel", crossdock: "Crossdock" };

async function loadData() {
  const [plRes, subRes, tankRes] = await Promise.all([
    (supabase as any).from("storage_places").select("*").order("location").order("name"),
    (supabase as any).from("pgs_substances").select("*, gas_types(name)"),
    (supabase as any).from("bulk_storage_tanks").select("*, gas_types(name)"),
  ]);
  const places: Place[] = plRes.data || [];
  const substances: SubstanceRow[] = (subRes.data || []).map((s: any) => ({
    ...s,
    gas_type_name: s.gas_types?.name || "(Onbekende stof)",
  }));
  const tanks: TankRow[] = (tankRes.data || []).map((t: any) => ({
    ...t,
    gas_type_name: t.gas_types?.name || "(Onbekende stof)",
  }));
  return { places, substances, tanks };
}

export async function generatePGSPerPlacePDF(filterLocation?: string, filterTypes?: PlaceType[]) {
  const { places, substances, tanks } = await loadData();
  const now = new Date();
  const locTitle = filterLocation ? (LOC_LABEL[filterLocation] || filterLocation) : "Emmen & Tilburg";

  let filteredPlaces = places.filter((p) => !filterLocation || p.location === filterLocation);
  if (filterTypes && filterTypes.length > 0) {
    filteredPlaces = filteredPlaces.filter((p) => filterTypes.includes(p.place_type));
  }
  const allPlaces: (Place & { __virtual?: boolean })[] = [
    ...filteredPlaces,
    {
      id: "__none__",
      location: filterLocation || "sol_emmen",
      name: "(Niet toegewezen)",
      code: null,
      place_type: "permanent",
      max_residence_hours: null,
      pgs_guideline: "-",
      description: null,
      notes: null,
      __virtual: true,
    },
  ];

  const activePlaces = allPlaces.filter((place) => {
    const subs = substances.filter(
      (s) => (s.storage_place_id || "__none__") === place.id && (!filterLocation || s.location === filterLocation),
    );
    const placeTanks = tanks.filter(
      (t) => (t.storage_place_id || "__none__") === place.id && (!filterLocation || t.location === filterLocation),
    );
    const isIncidental = place.place_type === "temporary" || place.place_type === "crossdock";
    if (subs.length === 0 && placeTanks.length === 0 && !isIncidental) return false;
    if (place.__virtual && subs.length === 0 && placeTanks.length === 0) return false;
    return true;
  });

  const rep = await new SolReport({
    orientation: "landscape",
    runningTitle: "PGS Register - registratie per opslagplaats",
    runningRight: `SOL ${locTitle} · PGS 15:2021`,
    generatedAt: now,
  }).init();

  rep.corporateBanner(
    "PGS Register — per opslagplaats",
    `Registratie gevaarlijke stoffen & bulktanks conform PGS 15:2021 v1.0 · SOL ${locTitle}`,
    [
      ["Rapportdatum", fmtDate(now)],
      ["Vestiging", locTitle],
      ["Opslagplaatsen", `${activePlaces.length} actief`],
      ["Normkader", "PGS 15:2021 v1.0"],
    ],
  );

  activePlaces.forEach((place, idx) => {
    const subs = substances.filter(
      (s) => (s.storage_place_id || "__none__") === place.id && (!filterLocation || s.location === filterLocation),
    );
    const placeTanks = tanks.filter(
      (t) => (t.storage_place_id || "__none__") === place.id && (!filterLocation || t.location === filterLocation),
    );
    const isIncidental = place.place_type === "temporary" || place.place_type === "crossdock";

    if (idx > 0) {
      rep.addPage();
    }

    const metaParts = [
      `Locatie: SOL ${LOC_LABEL[place.location] || place.location}`,
      `Type: ${TYPE_LABEL[place.place_type]}`,
      `Richtlijn: ${place.pgs_guideline}`,
      place.max_residence_hours != null ? `Max. verblijftijd: ${place.max_residence_hours} u` : null,
      place.code ? `Code: ${place.code}` : null,
    ].filter(Boolean);

    rep.section(place.name, metaParts.join("  ·  "), 38);

    const totalMaxKg =
      subs.reduce((a, s) => a + Number(s.max_allowed_kg || 0), 0) +
      placeTanks.reduce((a, t) => a + Number(t.capacity_kg || 0), 0);
    const totalStockKg =
      subs.reduce((a, s) => a + Number(s.current_stock_kg || 0), 0) +
      placeTanks.reduce((a, t) => a + Number(t.current_level_kg || 0), 0);
    const avgPct = totalMaxKg > 0 ? Math.round((totalStockKg / totalMaxKg) * 100) : 0;

    rep.kpiRow([
      { label: "Stoffen / Tanks", value: `${subs.length} / ${placeTanks.length}`, accent: SOL.blue },
      { label: "Actuele voorraad", value: fmt(totalStockKg), unit: "kg", accent: SOL.lightBlue },
      { label: "Vergund / Max", value: fmt(totalMaxKg), unit: "kg", accent: SOL.navy },
      {
        label: "Totale bezetting",
        value: `${avgPct}%`,
        accent: avgPct >= 95 ? SOL.neg : avgPct >= 80 ? SOL.accent : SOL.pos,
      },
    ]);

    if (place.description) {
      rep.calloutBox("Omschrijving opslagplaats", place.description, { accent: SOL.blue, bodySize: 8.0 });
    }

    if (subs.length > 0) {
      autoTable(
        rep.doc,
        rep.tableDefaults({
          head: [["Stof", "UN-nr", "GEVI", "PGS", "GHS", "Klasse", "Max. (kg)", "Huidig (kg)", "Bezetting", "Opmerking"]],
          body: subs.map((s) => {
            const pct = s.max_allowed_kg > 0 ? Math.round((s.current_stock_kg / s.max_allowed_kg) * 100) : 0;
            return [
              safe(s.gas_type_name),
              safe(s.un_number || "-"),
              safe(s.gevi_number || "-"),
              safe(s.pgs_guideline || "-"),
              safe((s.hazard_symbols || []).join(", ") || "-"),
              safe(s.storage_class || "-"),
              fmt(s.max_allowed_kg),
              fmt(s.current_stock_kg),
              `${pct}%`,
              safe(s.notes || "-"),
            ];
          }),
          styles: { font: "helvetica", fontSize: 7.8, cellPadding: { top: 1.8, bottom: 1.8, left: 2, right: 2 }, textColor: SOL.text, halign: "left" },
          columnStyles: {
            0: { fontStyle: "bold", cellWidth: 44 },
            6: { halign: "right" },
            7: { halign: "right", fontStyle: "bold" },
            8: { halign: "right", fontStyle: "bold" },
          },
          didParseCell: (data) => {
            if (data.section === "head" && (data.column.index === 6 || data.column.index === 7 || data.column.index === 8)) {
              data.cell.styles.halign = "right";
            }
            if (data.section === "body" && data.column.index === 8) {
              const pct = parseInt(String(data.cell.raw || "0"), 10);
              if (pct >= 95) data.cell.styles.textColor = SOL.neg;
              else if (pct >= 80) data.cell.styles.textColor = SOL.accent;
              else data.cell.styles.textColor = SOL.pos;
            }
          },
        }),
      );
      rep.afterTable(5);
    }

    if (placeTanks.length > 0) {
      autoTable(
        rep.doc,
        rep.tableDefaults({
          head: [["Bulktank", "Tank-nr", "Stof", "UN-nr", "PGS", "Capaciteit (kg)", "Huidig (kg)", "Bezetting"]],
          body: placeTanks.map((t) => {
            const pct = t.capacity_kg > 0 ? Math.round((t.current_level_kg / t.capacity_kg) * 100) : 0;
            return [
              safe(t.tank_name),
              safe(t.tank_number || "-"),
              safe(t.gas_type_name),
              safe(t.un_number || "-"),
              safe(t.pgs_guideline || "-"),
              fmt(t.capacity_kg),
              fmt(t.current_level_kg),
              `${pct}%`,
            ];
          }),
          headStyles: { fillColor: SOL.navy, textColor: SOL.white, fontStyle: "bold", lineColor: SOL.gold, lineWidth: { bottom: 0.65 } },
          styles: { font: "helvetica", fontSize: 7.8, cellPadding: { top: 1.8, bottom: 1.8, left: 2, right: 2 }, textColor: SOL.text, halign: "left" },
          columnStyles: {
            0: { fontStyle: "bold" },
            5: { halign: "right" },
            6: { halign: "right", fontStyle: "bold" },
            7: { halign: "right", fontStyle: "bold" },
          },
          didParseCell: (data) => {
            if (data.section === "head" && data.column.index >= 5) data.cell.styles.halign = "right";
            if (data.section === "body" && data.column.index === 7) {
              const pct = parseInt(String(data.cell.raw || "0"), 10);
              if (pct >= 95) data.cell.styles.textColor = SOL.neg;
              else if (pct >= 80) data.cell.styles.textColor = SOL.accent;
              else data.cell.styles.textColor = SOL.pos;
            }
          },
        }),
      );
      rep.afterTable(5);
    }

    if (subs.length === 0 && placeTanks.length === 0 && isIncidental) {
      rep.calloutBox(
        "Geen actuele voorraad geregistreerd",
        "Deze locatie wordt uitsluitend incidenteel gebruikt en is conform PGS 15:2021 opgenomen in het register.",
        { accent: SOL.blue, bodySize: 8.0 },
      );
    }

    if (place.place_type === "crossdock" || place.place_type === "temporary") {
      const note =
        place.place_type === "crossdock"
          ? "Crossdock: deze tabel toont wat hier maximaal aanwezig kan zijn, niet de actuele voorraad."
          : `Tijdelijke/incidentele opslag${place.max_residence_hours != null ? ` - maximale verblijftijd ${place.max_residence_hours} uur` : ""}.`;
      rep.notes("PGS 15:2021 aandachtspunt", [note]);
    }
  });

  rep.save(`SOL_PGS_Register_per_opslagplaats_${now.toISOString().split("T")[0]}.pdf`);
}

export async function generatePGSPerPlaceExcel(filterLocation?: string, filterTypes?: PlaceType[]) {
  const { places, substances, tanks } = await loadData();
  const wb = XLSX.utils.book_new();

  // Overview sheet
  const overviewRows: any[] = [];
  let filteredPlaces = places.filter(p => !filterLocation || p.location === filterLocation);
  if (filterTypes && filterTypes.length > 0) {
    filteredPlaces = filteredPlaces.filter(p => filterTypes.includes(p.place_type));
  }
  for (const place of filteredPlaces) {
    const subs = substances.filter(s => s.storage_place_id === place.id);
    const placeTanks = tanks.filter(t => t.storage_place_id === place.id);
    overviewRows.push({
      Opslagplaats: place.name,
      Code: place.code || "",
      Locatie: LOC_LABEL[place.location] || place.location,
      Type: TYPE_LABEL[place.place_type],
      "Max. verblijftijd (u)": place.max_residence_hours ?? "",
      PGS: place.pgs_guideline,
      "Aantal stoffen": subs.length,
      "Aantal tanks": placeTanks.length,
      "Totale max. (kg)": subs.reduce((a, s) => a + Number(s.max_allowed_kg || 0), 0) + placeTanks.reduce((a, t) => a + Number(t.capacity_kg || 0), 0),
      "Totaal aanwezig (kg)": subs.reduce((a, s) => a + Number(s.current_stock_kg || 0), 0) + placeTanks.reduce((a, t) => a + Number(t.current_level_kg || 0), 0),
      Beschrijving: place.description || "",
    });
  }
  const wsOverview = XLSX.utils.json_to_sheet(overviewRows);
  XLSX.utils.book_append_sheet(wb, wsOverview, "Overzicht");

  // One sheet per place
  for (const place of filteredPlaces) {
    const subs = substances.filter(s => s.storage_place_id === place.id);
    const placeTanks = tanks.filter(t => t.storage_place_id === place.id);
    const isIncidental = place.place_type === "temporary" || place.place_type === "crossdock";
    if (subs.length === 0 && placeTanks.length === 0 && !isIncidental) continue;

    const rows: any[] = subs.map(s => ({
      Soort: "Stof",
      Naam: s.gas_type_name,
      "UN-nr": s.un_number || "",
      GEVI: s.gevi_number || "",
      PGS: s.pgs_guideline,
      GHS: (s.hazard_symbols || []).join(", "),
      Klasse: s.storage_class || "",
      "Max. (kg)": Number(s.max_allowed_kg),
      "Huidig (kg)": Number(s.current_stock_kg),
      "% bezetting": s.max_allowed_kg > 0 ? Math.round((s.current_stock_kg / s.max_allowed_kg) * 100) : 0,
      Opmerking: s.notes || "",
    }));
    for (const t of placeTanks) {
      rows.push({
        Soort: "Bulktank",
        Naam: `${t.tank_name}${t.tank_number ? ` (${t.tank_number})` : ""}`,
        "UN-nr": t.un_number || "",
        GEVI: "",
        PGS: t.pgs_guideline,
        GHS: (t.hazard_symbols || []).join(", "),
        Klasse: "",
        "Max. (kg)": Number(t.capacity_kg),
        "Huidig (kg)": Number(t.current_level_kg),
        "% bezetting": t.capacity_kg > 0 ? Math.round((t.current_level_kg / t.capacity_kg) * 100) : 0,
        Opmerking: place.place_type === "crossdock" ? `Max. verblijftijd: ${place.max_residence_hours ?? "—"} u` : "",
      });
    }
    if (rows.length === 0 && isIncidental) {
      rows.push({
        Soort: "—",
        Naam: "(Geen actuele voorraad — incidenteel gebruik)",
        "UN-nr": "",
        GEVI: "",
        PGS: place.pgs_guideline,
        GHS: "",
        Klasse: "",
        "Max. (kg)": "",
        "Huidig (kg)": "",
        "% bezetting": "",
        Opmerking: place.max_residence_hours != null ? `Max. verblijftijd: ${place.max_residence_hours} u` : "Tijdelijke/incidentele opslag",
      });
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    // Excel sheet names max 31 chars, no special chars
    const sheetName = `${place.name}`.replace(/[\\/:*?\[\]]/g, "_").slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, sheetName || `Plaats ${place.id.slice(0, 6)}`);
  }

  XLSX.writeFile(wb, `pgs-register-per-opslagplaats-${new Date().toISOString().split("T")[0]}.xlsx`);
}
