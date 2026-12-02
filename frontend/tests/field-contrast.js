import { expect } from "@playwright/test";

export async function expectFieldContrast(field, panelSelector, { placeholder = false } = {}) {
  const ratios = await field.evaluate((element, { panelSelector, placeholder }) => {
    const luminance = color => {
      const channels = color.match(/\d+(?:\.\d+)?/g).slice(0, 3).map(Number);
      const linear = channels.map(channel => {
        const srgb = channel / 255;
        return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    const contrast = (first, second) => {
      const values = [luminance(first), luminance(second)];
      return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
    };
    const { borderTopColor, backgroundColor, opacity } = getComputedStyle(element);
    const panelColor = getComputedStyle(element.closest(panelSelector)).backgroundColor;
    const placeholderStyle = getComputedStyle(element, "::placeholder");
    const opaque = color => color.startsWith("rgb(");
    return {
      border: Math.min(contrast(borderTopColor, panelColor), contrast(borderTopColor, backgroundColor)),
      opaque: Number(opacity) === 1 && [borderTopColor, backgroundColor, panelColor].every(opaque),
      placeholder: placeholder ? contrast(placeholderStyle.color, backgroundColor) : null,
      placeholderOpaque: opaque(placeholderStyle.color) && Number(placeholderStyle.opacity) === 1,
    };
  }, { panelSelector, placeholder });
  expect.soft(ratios.opaque, "field border and adjoining backgrounds are opaque").toBe(true);
  expect.soft(ratios.border, "field border against both adjoining backgrounds").toBeGreaterThanOrEqual(3);
  if (placeholder) {
    expect.soft(ratios.placeholderOpaque, "placeholder color is opaque").toBe(true);
    expect.soft(ratios.placeholder, "placeholder against field fill").toBeGreaterThanOrEqual(4.5);
  }
}
