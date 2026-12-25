import { describe, expect, it } from "vitest";
import {
  ADMIN_PATHS,
  ADMIN_SECTIONS,
  groupBySection,
  MOVED_PRODUCTION_TABS,
  NAVIGATION_ITEMS,
  getNavigationGroups,
  isNavigationItemActive,
} from "./navigation";

describe("gedeelde navigatie", () => {
  it("houdt labels en paden uniek voor alle navigatie-oppervlakken", () => {
    expect(new Set(NAVIGATION_ITEMS.map(item => item.path)).size).toBe(NAVIGATION_ITEMS.length);
    expect(new Set(NAVIGATION_ITEMS.map(item => item.label)).size).toBe(NAVIGATION_ITEMS.length);
  });

  it("toont admins de groepen Planning, Aanvragen, Veiligheid en Beheer in die volgorde", () => {
    expect(getNavigationGroups(true).map(group => group.label)).toEqual(["Planning", "Aanvragen", "Veiligheid", "Beheer"]);
  });

  it("verbergt de groep Beheer voor niet-admins", () => {
    expect(getNavigationGroups(false).map(group => group.label)).toEqual(["Planning", "Aanvragen", "Veiligheid"]);
  });

  it("plaatst PGS-register, Toolbox, Weekaftrap en Cilindercontrole onder Veiligheid, en voegt Omgevingsvergunning toe bij PGS-rechten", () => {
    const veiligheidBasis = getNavigationGroups(false, false).find(group => group.label === "Veiligheid");
    expect(veiligheidBasis?.items.map(item => item.path)).toEqual([
      "/pgs-register",
      "/toolbox",
      "/weekaftrap",
      "/cilindercontrole",
    ]);

    const veiligheidMetPgs = getNavigationGroups(false, true).find(group => group.label === "Veiligheid");
    expect(veiligheidMetPgs?.items.map(item => item.path)).toEqual([
      "/pgs-register",
      "/pgs-register?tab=vergunning",
      "/toolbox",
      "/weekaftrap",
      "/cilindercontrole",
    ]);
  });

  it("toont Jaartelling alleen voor admin en supervisor", () => {
    const planningBasis = getNavigationGroups(false, false, false).find(group => group.label === "Planning");
    expect(planningBasis?.items.map(item => item.path)).not.toContain("/jaartelling");

    const planningSupervisor = getNavigationGroups(false, true, true).find(group => group.label === "Planning");
    expect(planningSupervisor?.items.map(item => item.path)).toContain("/jaartelling");

    const planningAdmin = getNavigationGroups(true).find(group => group.label === "Planning");
    expect(planningAdmin?.items.map(item => item.path)).toContain("/jaartelling");
  });

  it("heeft één startpunt voor het dagoverzicht", () => {
    const paths = NAVIGATION_ITEMS.map(item => item.path);
    expect(paths).toContain("/");
    expect(paths).not.toContain("/dagoverzicht");
  });

  it("markeert het juiste beheeronderdeel op basis van het tabblad", () => {
    const settings = { path: "/admin?tab=settings" };
    const requests = { path: "/admin?tab=requests" };
    expect(isNavigationItemActive(settings, "/admin", "?tab=settings")).toBe(true);
    expect(isNavigationItemActive(requests, "/admin", "?tab=settings")).toBe(false);
    expect(isNavigationItemActive(requests, "/admin", "")).toBe(false);
    expect(isNavigationItemActive({ path: "/admin?tab=overzicht" }, "/admin", "")).toBe(true);
    expect(isNavigationItemActive({ path: "/productie" }, "/productie", "?tab=droogijs")).toBe(true);
  });

  it("koppelt elk beheertabblad aan het beheerpaneel", () => {
    expect(ADMIN_SECTIONS.filter(section => section.tab).map(section => section.tab)).toEqual([
      "overzicht", "requests", "calendar", "employees", "tasks", "logbook", "settings",
    ]);
  });

  it("stuurt oude productietabbladen door naar Veiligheid", () => {
    expect(MOVED_PRODUCTION_TABS["pgs-register"]).toBe("/pgs-register?tab=register");
    expect(MOVED_PRODUCTION_TABS.plattegrond).toBe("/pgs-register?tab=plattegrond");
  });

  it("deelt Beheer overal in dezelfde groepen in: Personeel, Werk, Gegevens en Systeem", () => {
    const groups = groupBySection(ADMIN_SECTIONS);
    expect(groups.map((group) => group.title)).toEqual([null, "Personeel", "Werk", "Gegevens", "Systeem"]);
    expect(groups.map((group) => group.items.map((item) => item.label))).toEqual([
      ["Beheeroverzicht"],
      ["Verlofaanvragen", "Teamkalender", "Medewerkers", "Rollen"],
      ["Taken", "Toolbox-logboek"],
      ["Ramses-correcties", "Synchronisatie"],
      ["Instellingen", "Technisch beheer"],
    ]);
  });

  it("geeft elke beheerpagina hetzelfde zijmenu, ook Rollen, Synchronisatie, Ramses-correcties en Technisch beheer", () => {
    expect(ADMIN_PATHS).toEqual(["/admin", "/rollen", "/ramses-correcties", "/sync-instellingen", "/technisch-beheer"]);
  });
});
