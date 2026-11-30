import { parent, tileUrl, type Tile } from './pyramid';

/** A tile as it was got: its picture, and the tile it is a picture of, which is the one asked for or one above it. */
export type Got<T> = { image: T; of: Tile };

/** Not one tile of a world's picture could be had: not the one asked for, nor any above it. */
export class NoTiles extends Error {
  constructor() {
    super('The picture of the world could not be fetched');
    this.name = 'NoTiles';
  }
}

const keyOf = ({ z, x, y }: Tile): string => `${z}/${x}/${y}`;

/**
 * Gets tiles of a world's picture from where they are, each once however often it is asked for while it is on its way. A tile that does not come is
 * the tile above it, which shows the same place less finely, and so on up; with none at all, `NoTiles`. A tile that did not come
 * is asked for again the next time it is wanted: the network may be back.
 *
 * Nothing is kept here once it has come. The browser keeps what it has fetched, and whoever draws keeps what it draws from.
 */
export class TileSource<T> {
  private readonly coming = new Map<string, Promise<T>>();
  private readonly gone = new Set<string>();

  constructor(
    private readonly load: (url: string) => Promise<T>,
    private readonly base: string,
  ) {}

  /** How many of the tiles asked for did not come, and were had from above. */
  get missed(): number {
    return this.gone.size;
  }

  async get(tile: Tile): Promise<Got<T>> {
    for (let of: Tile | null = tile; of; of = parent(of)) {
      try {
        const image = await this.one(of);
        if (of === tile) this.gone.delete(keyOf(tile));
        return { image, of };
      } catch {
        if (of === tile) this.gone.add(keyOf(tile));
      }
    }
    throw new NoTiles();
  }

  private one(tile: Tile): Promise<T> {
    const key = keyOf(tile);
    let coming = this.coming.get(key);
    if (!coming) {
      coming = this.load(tileUrl(tile, this.base)).finally(() => this.coming.delete(key));
      this.coming.set(key, coming);
    }
    return coming;
  }
}

/** A tile's picture from the network: fetched, and decoded off the page's own thread. */
export async function loadBitmap(url: string): Promise<ImageBitmap> {
  const response = await fetch(url, { mode: 'cors' });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return createImageBitmap(await response.blob());
}
