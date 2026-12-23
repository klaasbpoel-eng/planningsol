/** Where each daily setting lives, for the settings search and old links. */
export type SettingsTab = "production" | "planning" | "customers" | "appearance";

export interface SettingsEntry {
  id: string;
  label: string;
  description: string;
  tab: SettingsTab;
  keywords: string[];
}

export const SETTINGS_INDEX: SettingsEntry[] = [
  { id: "cilinders", label: "Gascilinders", description: "Productie · gastypes en cilindergroottes", tab: "production", keywords: ["gas", "cilinder", "gastype", "grootte", "inhoud"] },
  { id: "droogijs", label: "Droogijs", description: "Productie · producttypes, verpakkingen en capaciteit", tab: "production", keywords: ["droogijs", "pellets", "verpakking", "capaciteit", "kg"] },
  { id: "standaardklant", label: "Standaardklant", description: "Productie · klant die bij nieuwe orders vooraf is ingevuld", tab: "production", keywords: ["klant", "standaard", "order", "voorkeur"] },
  { id: "verloftypes", label: "Verloftypes", description: "Verlof en planning · soorten verlof en hun kleur", tab: "planning", keywords: ["verlof", "vakantie", "ziek", "type", "kleur"] },
  { id: "categorieen", label: "Taakcategorieën", description: "Verlof en planning · categorieën voor taken en de kalender", tab: "planning", keywords: ["taak", "categorie", "kalender", "planning", "kleur"] },
  { id: "klanten", label: "Klanten", description: "Klanten · klantenlijst, vestigingen en zichtbaarheid", tab: "customers", keywords: ["klant", "klanten", "debiteur", "vestiging", "zichtbaar"] },
  { id: "weergave", label: "Weergave & thema", description: "Weergave · licht/donker, SOL-kleurpalet en achtergrondmotief", tab: "appearance", keywords: ["thema", "kleur", "weergave", "donker", "licht", "contrast", "huisstijl", "achtergrond", "motief"] },
];

/** Old tab names keep working: "general" moved into Productie. */
export function resolveSettingsTab(value: string | null): SettingsTab {
  if (value === "planning" || value === "customers" || value === "appearance") return value;
  return "production";
}

/** Old advanced tabs moved to Technisch beheer; returns the tab there, or null. */
export function technicalTabFor(value: string | null): "server" | "gegevens" | null {
  if (value === "deployment") return "server";
  if (value === "migration") return "gegevens";
  return null;
}

export function searchSettings(query: string): SettingsEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return SETTINGS_INDEX.filter((entry) => {
    const hay = `${entry.label} ${entry.description} ${entry.keywords.join(" ")}`.toLowerCase();
    return words.every((word) => hay.includes(word));
  });
}
