import { describe, expect, it } from "vitest";
import {
  CHECKLIST_DOC_CODE,
  CHECKLIST_DOC_REVISION_DATE,
  checklistSummaryStats,
  checklistToPayload,
  countNonConform,
  createEmptyChecklist,
  rowToChecklist,
  toggleArrayValue,
  validateChecklist,
} from "./equipmentChecklist";

describe("equipmentChecklist (RE.SOL.053.97.9)", () => {
  it("maakt een leeg formulier met de officiële documentcode en revisiedatum", () => {
    const empty = createEmptyChecklist("sol_emmen", "Jan Janssen");
    expect(empty.doc_code).toBe(CHECKLIST_DOC_CODE);
    expect(empty.doc_revision_date).toBe(CHECKLIST_DOC_REVISION_DATE);
    expect(empty.location).toBe("sol_emmen");
    expect(empty.status).toBe("concept");
    expect(empty.inspector_name).toBe("Jan Janssen");
  });

  it("telt niet-conforme bevindingen over alle drie de secties", () => {
    const item = createEmptyChecklist();
    item.cylinder_checks = { schouderkleur: "conform", body_kleur: "niet_conform" };
    item.bundle_checks = { afpersen: "niet_conform", eigenaar: "conform" };
    item.valve_checks = { kap: "nvt", draad_conditie: "niet_conform" };
    expect(countNonConform(item)).toBe(3);
  });

  it("valideert concept- en definitief opslaan correct", () => {
    const item = createEmptyChecklist();
    expect(validateChecklist(item, false)).toMatch(/ordernummer|leverancier|serienummer/i);

    item.order_number = "NL-2026-100";
    expect(validateChecklist(item, false)).toBeNull();

    item.inspector_name = "";
    expect(validateChecklist(item, true)).toMatch(/controleur/i);

    item.inspector_name = "Jan";
    expect(validateChecklist(item, true)).toMatch(/Vrijgegeven of Afgekeurd/i);

    item.qc_decision = "vrijgegeven";
    expect(validateChecklist(item, true)).toMatch(/QC-controleur/i);

    item.qc_name = "Piet QC";
    expect(validateChecklist(item, true)).toBeNull();
  });

  it("berekent samenvatting en zet rijen rond via payload <-> row", () => {
    const a = createEmptyChecklist();
    a.order_number = "1";
    const b = createEmptyChecklist();
    b.order_number = "2";
    b.status = "afgerond";
    b.qc_decision = "vrijgegeven";
    const c = createEmptyChecklist();
    c.order_number = "3";
    c.status = "afgerond";
    c.qc_decision = "afgekeurd";
    c.cylinder_checks = { body_kleur: "niet_conform" };

    expect(checklistSummaryStats([a, b, c])).toEqual({
      total: 3,
      draft: 1,
      released: 1,
      rejected: 1,
      withNonConform: 1,
    });

    const payload = checklistToPayload(c, { userId: "u1", finalize: true });
    expect(payload.status).toBe("afgerond");
    expect(payload.qc_signed_by).toBe("u1");
    expect(typeof payload.finalized_at).toBe("string");

    const roundtrip = rowToChecklist({ id: "abc", ...payload });
    expect(roundtrip.id).toBe("abc");
    expect(roundtrip.qc_decision).toBe("afgekeurd");
    expect(roundtrip.cylinder_checks.body_kleur).toBe("niet_conform");
  });

  it("schakelt checkbox-waarden aan en uit", () => {
    expect(toggleArrayValue([], "nieuw")).toEqual(["nieuw"]);
    expect(toggleArrayValue(["nieuw", "herkeur"], "nieuw")).toEqual(["herkeur"]);
  });
});
