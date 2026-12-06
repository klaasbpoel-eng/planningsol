import React from "react";
import {
  Flame,
  Wind,
  ShieldAlert,
  ClipboardCheck,
  Tag,
  Award,
  Wrench,
  Users,
  Sparkles,
  BookOpen,
  Droplets,
  Truck,
  Zap,
} from "lucide-react";

export interface SolToolboxVisualMeta {
  docCode: string | null;
  locationBadge: "SOL Emmen" | "SOL Tilburg" | "Emmen & Tilburg" | null;
  accentColor: "blue" | "sky" | "coral";
  Icon: React.ComponentType<{ className?: string }>;
}

const DOC_CODE_REGEX = /\b((?:SF|QA|LG)\.\d{3}(?:\.[a-z])?|EIGA\s*Doc\s*[\d./]+|NEN\s*\d+|EN\s*12195-2|20\.\d{3}|ISO\/FSSC\s*22000)\b/i;

export function getSolToolboxVisualMeta(
  title: string,
  category: string,
  description?: string | null,
  isMandatory?: boolean
): SolToolboxVisualMeta {
  const haystack = `${title} ${description || ""}`;
  const lower = haystack.toLowerCase();
  const codeMatch = haystack.match(DOC_CODE_REGEX);
  const docCode = codeMatch ? codeMatch[1].toUpperCase() : null;

  let locationBadge: SolToolboxVisualMeta["locationBadge"] = null;
  const hasEmmen = /\bemmen\b/i.test(title);
  const hasTilburg = /\btilburg\b/i.test(title);
  if (hasEmmen && hasTilburg) locationBadge = "Emmen & Tilburg";
  else if (hasEmmen) locationBadge = "SOL Emmen";
  else if (hasTilburg) locationBadge = "SOL Tilburg";

  let Icon: React.ComponentType<{ className?: string }> = BookOpen;
  if (/fakkelbrand|brandbare|warmtepisto|atex/.test(lower)) {
    Icon = Flame;
  } else if (/calamiteit|nitraat|ongeval|spill/.test(lower)) {
    Icon = ShieldAlert;
  } else if (/zuurstof|kooldioxide|co2|inerte|stikstof|argon|droogijs/.test(lower)) {
    Icon = Wind;
  } else if (/spoelen|prefilling|herkeurd/.test(lower)) {
    Icon = ClipboardCheck;
  } else if (/sticker|label|tape|etiket/.test(lower)) {
    Icon = Tag;
  } else if (/voedselveiligheid|haccp|food safety|gmp/.test(lower)) {
    Icon = Award;
  } else if (/pompwagen|spanband/.test(lower)) {
    Icon = Truck;
  } else if (/elektrisch/.test(lower)) {
    Icon = Zap;
  } else if (/gereedschap/.test(lower)) {
    Icon = Wrench;
  } else if (/legionella/.test(lower)) {
    Icon = Droplets;
  } else if (/bbs|gedrag|psycho|psa|tillen|rollen/.test(lower)) {
    Icon = Users;
  } else if (category.toLowerCase().includes("kwaliteit")) {
    Icon = Sparkles;
  }

  const accentColor: SolToolboxVisualMeta["accentColor"] = isMandatory
    ? "coral"
    : category.toLowerCase().includes("kwaliteit")
    ? "sky"
    : "blue";

  return { docCode, locationBadge, accentColor, Icon };
}
