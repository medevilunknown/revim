// A small button that opens a list of choices with a line of detail each. The browser keeps the list above everything else.
import { el, icon } from "./dom.js";

export interface PickerItem { id: string; label: string; detail?: string; /** Heading above this item and the ones after it. */ group?: string; disabled?: boolean }

export function createPicker(name: string, choose: (id: string) => void) {
  let items: PickerItem[] = [], value = "";
  const text = el("span");
  const list = el("div", { class: "picker-list", role: "menu", "aria-label": name, popover: "auto" });
  const button = el("button", { type: "button", class: "picker", "aria-haspopup": "menu", "aria-expanded": "false", onclick: open }, text);
  const rows = () => [...list.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];

  function draw(): void {
    list.replaceChildren(...items.flatMap(item => [
      item.group ? el("p", { role: "presentation" }, item.group) : null,
      el("button", { type: "button", role: "menuitemradio", tabindex: "-1", "aria-checked": String(item.id === value), "data-id": item.id, disabled: item.disabled, onclick: () => { list.hidePopover(); choose(item.id); } },
        el("span", {}, item.label, item.detail ? el("small", {}, item.detail) : null), item.id === value ? icon("check") : null)
    ]).filter(child => child !== null));
  }
  function open(): void {
    draw();
    list.showPopover();
    // Above the button when there is more room there, and never past an edge of the window.
    const at = button.getBoundingClientRect(), above = at.top > innerHeight - at.bottom;
    list.style.maxHeight = `${Math.max(120, (above ? at.top : innerHeight - at.bottom) - 12)}px`;
    list.style.left = `${Math.max(4, Math.min(at.left, innerWidth - list.offsetWidth - 4))}px`;
    list.style.top = `${above ? Math.max(4, at.top - list.offsetHeight - 4) : at.bottom + 4}px`;
    (list.querySelector<HTMLElement>("[aria-checked=true]:not(:disabled)") ?? rows()[0])?.focus();
  }
  list.addEventListener("toggle", event => button.setAttribute("aria-expanded", String((event as ToggleEvent).newState === "open")));
  list.addEventListener("keydown", event => {
    const all = rows(), at = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (next !== undefined && all.length) { event.preventDefault(); all[(next + all.length) % all.length].focus(); }
    else if (event.key === "Tab") { event.preventDefault(); list.hidePopover(); }
    event.stopPropagation(); // The map has shortcuts of its own.
  });

  /** `label` is what the button says; by default the chosen item's own name. */
  function set(next: PickerItem[], chosen: string, label?: string): void {
    const redraw = JSON.stringify([next, chosen]) !== JSON.stringify([items, value]);
    items = next; value = chosen;
    const current = items.find(item => item.id === chosen);
    text.textContent = label ?? current?.label ?? chosen;
    button.setAttribute("aria-label", `${name}: ${current?.label ?? chosen}`);
    button.title = [`${name}: ${current?.label ?? chosen}`, current?.detail].filter(Boolean).join("\n");
    // News that arrives while the list is open must not lose the person's place in it.
    if (redraw && list.matches(":popover-open")) { const id = (document.activeElement as HTMLElement | null)?.dataset.id; draw(); (rows().find(row => row.dataset.id === id) ?? rows()[0])?.focus(); }
  }
  return { element: el("span", { class: "picker-box" }, button, list), set };
}
