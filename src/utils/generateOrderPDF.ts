import autoTable from "jspdf-autotable";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import { SolReport, SOL, fmt, safe, slugify } from "@/lib/pdf/solPdfTheme";

export interface OrderItem {
  articleId: string;
  articleName: string;
  quantity: number;
}

export interface InternalOrder {
  id: string;
  order_number?: string;
  date: Date;
  from: string;
  to: string;
  items: OrderItem[];
  status: "pending" | "shipped" | "received";
  notes?: string;
}

const getLocationName = (loc: string) =>
  loc === "sol_emmen" ? "SOL Emmen" : loc === "sol_tilburg" ? "SOL Tilburg" : loc;

const STATUS_LABELS: Record<InternalOrder["status"], string> = {
  pending: "In behandeling",
  shipped: "Verzonden",
  received: "Ontvangen",
};

export const generateOrderPDF = async (order: InternalOrder): Promise<void> => {
  const displayOrderNumber = order.order_number || order.id;
  const fromLabel = getLocationName(order.from);
  const toLabel = getLocationName(order.to);
  const totalQuantity = order.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

  const report = await new SolReport({
    orientation: "portrait",
    runningTitle: `Interne bestelling ${displayOrderNumber}`,
    runningRight: `${fromLabel} -> ${toLabel}`,
    generatedAt: order.date,
  }).init();

  report.corporateBanner(
    "Interne Bestelling",
    `Vestigingslevering ${fromLabel} -> ${toLabel}`,
    [
      ["Ordernummer", displayOrderNumber],
      ["Datum", format(order.date, "d MMM yyyy, HH:mm", { locale: nl })],
      ["Status", STATUS_LABELS[order.status] ?? order.status],
      ["Artikelen", `${order.items.length} regels (${fmt(totalQuantity)} st.)`],
    ],
  );

  report.kpiRow([
    { label: "Afzender (Van)", value: fromLabel, accent: SOL.blue },
    { label: "Bestemming (Naar)", value: toLabel, accent: SOL.lightBlue },
    {
      label: "Totaal aantal",
      value: fmt(totalQuantity),
      unit: "stuks",
      footnote: `${order.items.length} artikelregels`,
      accent: SOL.gold,
    },
  ]);

  report.section("Bestelde artikelen", `${order.items.length} regels`, 32);

  const body = order.items.map((item, idx) => [
    String(idx + 1),
    safe(item.articleId),
    safe(item.articleName),
    fmt(item.quantity),
  ]);
  body.push(["", "", "Totaal", fmt(totalQuantity)]);

  autoTable(
    report.doc,
    report.tableDefaults({
      head: [["#", "Artikelnummer", "Omschrijving", "Aantal"]],
      body,
      columnStyles: {
        0: { halign: "center", cellWidth: 10, textColor: SOL.muted },
        1: { halign: "left", fontStyle: "bold", cellWidth: 38 },
        2: { halign: "left" },
        3: { halign: "right", fontStyle: "bold", cellWidth: 24 },
      },
      didParseCell: (data) => {
        if (data.section === "head") {
          if (data.column.index === 0) data.cell.styles.halign = "center";
          if (data.column.index === 1 || data.column.index === 2) data.cell.styles.halign = "left";
          return;
        }
        if (data.row.index === body.length - 1) {
          data.cell.styles.fillColor = SOL.totalRow;
          data.cell.styles.fontStyle = "bold";
        }
      },
    }),
  );

  report.afterTable(6);

  if (order.notes?.trim()) {
    report.calloutBox("Opmerkingen / leverinstructies", order.notes.trim(), {
      accent: SOL.gold,
      bg: SOL.goldTint,
    });
  }

  report.save(`SOL_Bestelling_${slugify(displayOrderNumber)}.pdf`);
};
