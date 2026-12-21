/** True on macOS / iOS, where shortcuts use ⌘ instead of Ctrl. */
export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/i.test(
  (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? navigator.userAgent,
);

// Modifier order follows each platform's convention: ⇧⌘O on macOS, Ctrl+Shift+O elsewhere.
const ORDER_MAC = ["shift", "mod"];
const ORDER_PC = ["mod", "shift"];

/** Platform-aware shortcut parts: shortcut("shift","mod","O") -> ["⇧","⌘","O"] or ["Ctrl","Shift","O"]. */
export function shortcut(...keys: string[]): string[] {
  const order = isMac ? ORDER_MAC : ORDER_PC;
  const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
  return [...keys].sort((a, b) => rank(a) - rank(b)).map((k) => {
    if (k === "mod") return isMac ? "⌘" : "Ctrl";
    if (k === "shift") return isMac ? "⇧" : "Shift";
    return k;
  });
}

/** Single-string label: "⌘K", "⇧⌘O" on Mac; "Ctrl+K", "Ctrl+Shift+O" elsewhere. */
export function shortcutLabel(...keys: string[]): string {
  return shortcut(...keys).join(isMac ? "" : "+");
}
