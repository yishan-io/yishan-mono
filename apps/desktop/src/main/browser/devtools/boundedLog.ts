/** Keeps the newest `capacity` items, dropping the oldest. */
export class BoundedLog<Item> {
  private items: Item[] = [];

  constructor(private readonly capacity: number) {}

  push(item: Item): void {
    this.items.push(item);
    if (this.items.length > this.capacity) this.items.splice(0, this.items.length - this.capacity);
  }

  /** Oldest first. */
  values(): readonly Item[] {
    return this.items;
  }
}

/** The newest `limit` items (oldest first) and how many older ones were left out. */
export function newest<Item>(items: readonly Item[], limit: number): { items: Item[]; omitted: number } {
  const count = Math.max(0, Math.floor(limit));
  const omitted = Math.max(0, items.length - count);
  return { items: items.slice(omitted), omitted };
}
