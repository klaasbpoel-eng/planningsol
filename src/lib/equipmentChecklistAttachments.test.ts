import { describe, expect, it } from "vitest";
import {
  MAX_CHECKLIST_PDF_BYTES,
  formatFileSize,
  sanitizeStorageFileName,
  validateChecklistPdfFile,
} from "./equipmentChecklistAttachments";

describe("equipmentChecklistAttachments", () => {
  it("formatteert bestandsgroottes netjes in Nederlands", () => {
    expect(formatFileSize(0)).toBe("0 KB");
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2 KB");
    expect(formatFileSize(1.5 * 1024 * 1024)).toBe("1,5 MB");
  });

  it("maakt bestandsnamen veilig voor Supabase Storage", () => {
    expect(sanitizeStorageFileName("Ramses O305 / CSUVQ2 (één).pdf")).toBe("Ramses_O305_CSUVQ2_een.pdf");
    expect(sanitizeStorageFileName("   .pdf")).toBe("bijlage.pdf");
  });

  it("accepteert geldige PDF's en weigert andere types, lege en te grote bestanden", () => {
    expect(validateChecklistPdfFile({ name: "Ramses_O305.pdf", type: "application/pdf", size: 42_000 })).toBeNull();
    expect(validateChecklistPdfFile({ name: "foto.png", type: "image/png", size: 1000 })).toContain("geen PDF");
    expect(validateChecklistPdfFile({ name: "leeg.pdf", type: "application/pdf", size: 0 })).toContain("leeg");
    expect(validateChecklistPdfFile({ name: "groot.pdf", type: "application/pdf", size: MAX_CHECKLIST_PDF_BYTES + 1 })).toContain("te groot");
  });
});
