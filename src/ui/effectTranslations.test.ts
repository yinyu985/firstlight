import { describe, expect, it } from "vitest";
import { DYNAMIC_EFFECT_DEFINITIONS } from "../shared/dynamicEffects";
import { effectText } from "./effectTranslations";

function expectLocalized(text: string) {
  expect(effectText("zh", text)).toBe(text);
  const english = effectText("en", text);
  expect(english, text).toMatch(/[a-z]/i);
  expect(english, text).not.toMatch(/\p{Script=Han}/u);
  expect(effectText("en", english)).toBe(english);
}

describe("effectText", () => {
  it.each(DYNAMIC_EFFECT_DEFINITIONS)("covers $label speed, parameters, hints and options, including hidden controls", (effect) => {
    expect(effectText("zh", effect.label)).toBe(effect.label);
    expect(effectText("en", effect.label)).toBe(effect.label);
    if (effect.speed.label) expectLocalized(effect.speed.label);
    if (effect.speed.hint) expectLocalized(effect.speed.hint);
    for (const parameter of effect.parameters) {
      expectLocalized(parameter.label);
      if (parameter.hint) expectLocalized(parameter.hint);
      if (parameter.kind === "select") {
        for (const option of parameter.options) expectLocalized(option.label);
      }
    }
  });

  it("covers AppShell effect labels, accessible names and color hints", () => {
    for (const text of [
      "动态背景动效",
      "动效",
      "动画速度",
      "动效颜色",
      "第一种动效颜色",
      "第二种动效颜色",
      "控制动画混合使用的两种主色",
      "左侧是圆点常态颜色，右侧是鼠标靠近时的发光颜色",
      "左侧是光柱顶部颜色，右侧是光柱底部颜色",
      "透明背景开启时，这两种颜色显示在星河下方",
      "雪花颜色",
      "控制所有雪花使用的颜色",
      "流光颜色",
      "控制整片丝绸流光使用的主色",
      "流动方向",
      "动效流动方向",
      "旋转整个颜色场的运动方向"
    ]) {
      expectLocalized(text);
    }
    expect(effectText("en", "第一种动效颜色")).not.toBe(effectText("en", "第二种动效颜色"));
  });

  it("keeps segmented controls concise in both languages", () => {
    const labels = ["开", "关", "方块", "圆点", "雪花"];
    expect(labels.map((text) => effectText("zh", text))).toEqual(labels);
    expect(labels.map((text) => effectText("en", text))).toEqual(["On", "Off", "Square", "Dot", "Snowflake"]);
  });

  it("preserves unrecognized strings without partial matches or inherited keys", () => {
    for (const text of ["", "未收录的动效", "Flow speed", "constructor", "__proto__"]) {
      expect(effectText("zh", text)).toBe(text);
      expect(effectText("en", text)).toBe(text);
    }
  });
});
