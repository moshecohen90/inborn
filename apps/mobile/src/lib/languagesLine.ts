/** The languages line: the first `max` names as given, plus how many the line left out. */
export function languagesLine(names: readonly string[], max = 4): { list: string[]; more: number } {
  return { list: names.slice(0, max), more: Math.max(0, names.length - max) };
}
