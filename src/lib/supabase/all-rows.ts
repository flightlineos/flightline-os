const PAGE = 1000;

/**
 * Every row of a query, not just the first 1,000 (the most the database API returns at once).
 * Give `page` a query with a stable order, e.g. `.order("id")`, ending in `.range(from, to)`.
 */
export async function allRows(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<{ data: Record<string, unknown>[]; error: { message: string } | null }> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) return { data: [], error };
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < PAGE) return { data: out, error: null };
  }
}
