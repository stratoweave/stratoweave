// The check boxes of a table's rows: what is selected is a set of names,
// which keeps the rows that a filter or another page hides.

/** The selection after a click on a row's box. With `from`, the row clicked
 * before it, every row between the two in `rows` goes the same way. */
export function withRowToggled(selected: Set<string>, rows: string[], name: string, from = ''): Set<string> {
  const on = !selected.has(name);
  const a = from ? rows.indexOf(from) : -1;
  const b = rows.indexOf(name);
  const range = a >= 0 && b >= 0 ? rows.slice(Math.min(a, b), Math.max(a, b) + 1) : [name];
  const next = new Set(selected);
  for (const n of range) {
    if (on) next.add(n);
    else next.delete(n);
  }
  return next;
}

/** The selection after a click on a box for all of `rows`: with every row,
 * or with none when every one was in it. */
export function withRowsToggled(selected: Set<string>, rows: string[]): Set<string> {
  const all = rows.every((n) => selected.has(n));
  const next = new Set(selected);
  for (const n of rows) {
    if (all) next.delete(n);
    else next.add(n);
  }
  return next;
}
