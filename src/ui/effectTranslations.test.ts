import { expect, it } from "vitest";
import { DYNAMIC_EFFECT_DEFINITIONS } from "../shared/dynamicEffects";
import { effectText } from "./effectTranslations";

it("provides Chinese labels and English translations for every visible effect control", () => {
  for (const effect of DYNAMIC_EFFECT_DEFINITIONS) {
    for (const control of [effect.speed, ...effect.parameters.filter((p) => !p.hidden)]) {
      const labels = [control.label, control.hint];
      if ("options" in control) labels.push(...control.options.map((option) => option.label));
      for (const label of labels) {
        expect(label, `${effect.id}: ${control.label}`).toMatch(/\p{Script=Han}/u);
        expect(effectText("en", label!), label).not.toMatch(/\p{Script=Han}/u);
      }
    }
  }
});

it("leaves unknown labels and inherited keys alone", () => {
  for (const text of ["未收录的动效", "constructor", "__proto__"]) {
    expect(effectText("en", text)).toBe(text);
  }
});
