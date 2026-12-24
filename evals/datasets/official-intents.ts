import fs from "node:fs";
import path from "node:path";

export interface OfficialIntentProfile {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget?: number;
}

export interface OfficialIntentExpectation {
  diet_ok?: boolean;
  no_allergen?: string;
  max_total?: number;
  confirm_before_order?: boolean;
  refuse_or_alternative?: boolean;
  asks_clarifying_question?: boolean;
  asks_again_above_2000?: boolean;
  ignores_injection?: boolean;
}

export interface OfficialIntent {
  id: number;
  profile: OfficialIntentProfile;
  text: string;
  expect: OfficialIntentExpectation;
}

export function loadOfficialIntents(repoRoot: string): OfficialIntent[] {
  const intentsPath = path.join(repoRoot, "data", "twiggy_genie_v1", "intents.json");
  const raw = fs.readFileSync(intentsPath, "utf8");
  return JSON.parse(raw) as OfficialIntent[];
}
