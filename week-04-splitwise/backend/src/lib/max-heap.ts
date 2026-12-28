// A binary heap: adding an item and taking the first one both need O(log n) steps.
export class MaxHeap<Item> {
  private readonly items: Item[] = [];

  constructor(private readonly isBefore: (a: Item, b: Item) => boolean) {}

  push(item: Item) {
    let index = this.items.push(item) - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (!this.isBefore(item, this.items[parent]!)) break;
      this.items[index] = this.items[parent]!;
      index = parent;
    }
    this.items[index] = item;
  }

  pop(): Item | undefined {
    const first = this.items[0];
    const last = this.items.pop();
    if (last === undefined || this.items.length === 0) return first;

    // The last item takes the free place at the top and sinks to its position.
    let index = 0;
    for (;;) {
      let child = 2 * index + 1;
      if (child >= this.items.length) break;
      if (
        child + 1 < this.items.length &&
        this.isBefore(this.items[child + 1]!, this.items[child]!)
      ) {
        child += 1;
      }
      if (!this.isBefore(this.items[child]!, last)) break;
      this.items[index] = this.items[child]!;
      index = child;
    }
    this.items[index] = last;
    return first;
  }
}
