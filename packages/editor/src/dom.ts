// Small DOM helpers. Document text only ever reaches the page through text nodes and attributes.
import { getIcon } from "./icons.js";

const SVG = "http://www.w3.org/2000/svg";
type Child = Node | string | null | undefined | false;
type Props = Record<string, string | number | boolean | undefined | ((event: never) => void)>;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (typeof value === "function") element.addEventListener(key.slice(2), value as EventListener);
    else element.setAttribute(key, value === true ? "" : String(value));
  }
  element.append(...children.filter((child): child is Node | string => child !== null && child !== undefined && child !== false));
  return element;
}
export function svg(tag: string, attributes: Record<string, string | number>): SVGElement {
  const element = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}
export function icon(id: string, className = "icon"): SVGElement {
  const element = svg("svg", { viewBox: "0 0 24 24", class: className, "aria-hidden": "true" });
  element.append(svg("path", { d: getIcon(id)?.path ?? getIcon("component")!.path }));
  return element;
}
export function iconButton(id: string, label: string, onclick: () => void, extra: Props = {}): HTMLButtonElement {
  return el("button", { class: "icon-button", type: "button", title: label, "aria-label": label.replace(/ \(.*\)$/, ""), onclick, ...extra }, icon(id));
}
export const glyph = (): SVGElement => {
  const mark = svg("svg", { viewBox: "0 0 24 24", class: "glyph", "aria-hidden": "true" });
  mark.append(svg("path", { d: "M1.9 16.4C1.7 14.4 2.1 12.8 3.1 11.3C2.8 8.4 3.1 5.7 4 3.2C5.9 3.8 7.5 5.2 8.7 7.2Q12 6.2 15.3 7.2C16.5 5.2 18.1 3.8 20 3.2C20.9 5.7 21.2 8.4 20.9 11.3C21.9 12.8 22.3 14.4 22.1 16.4M10.5 13.9L8 17M13.5 13.9L16 17M14.1 12.3A2.1 2.1 0 1 1 9.9 12.3A2.1 2.1 0 1 1 14.1 12.3ZM8.8 18.7A2.1 2.1 0 1 1 4.6 18.7A2.1 2.1 0 1 1 8.8 18.7ZM19.4 18.7A2.1 2.1 0 1 1 15.2 18.7A2.1 2.1 0 1 1 19.4 18.7Z" }));
  return mark;
};
