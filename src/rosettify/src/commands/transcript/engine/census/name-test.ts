/** Name patterns of the caller: `*` stands for any text, case is ignored. */
export function nameTest(pattern: string, contained = false): (names: readonly string[]) => boolean {
  const glob = pattern.toLowerCase().split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\S]*");
  const re = new RegExp(contained && !pattern.includes("*") ? glob : `^${glob}$`);
  return (names) => names.some((n) => re.test(n.toLowerCase()));
}
