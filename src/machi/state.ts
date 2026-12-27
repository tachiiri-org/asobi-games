// せかいの まち の 状態と、その 置き場。
//
// localStorage は つかわない（端末を かえると 消えるし、その子の アカウントに つかない）。
// ctx.save に 置く。キャラは かいた ときだけ 変わるので べつの 部分に 分ける——
// 毎秒の 保存に 256もじ×24人を のせ直すのは もったいない。
//
// 読めなかった ときに 書かない決まりは あそびば側（save.ts）が 持っているので、
// ここは 形の 面倒だけ 見る。欄が 1つ 欠けただけで 開けなくなる 形には しない。

import {
  BUILDINGS, CITIES, DOT, PEOPLE_MAX, RESIDENT_BONUS, ROOM_SLOTS, START_COINS, TILES,
  buildingById, furnitureById, workMs,
} from './data';
import type { MachiState, PeopleSave, Person } from './types';

export const blankDots = (): string => '.'.repeat(DOT * DOT);

export const newState = (): MachiState => ({
  version: 1,
  coins: START_COINS,
  here: CITIES[0].id,
  tiles: { [CITIES[0].id]: new Array<string | null>(TILES).fill(null) },
  opened: [CITIES[0].id],
  weapons: {},
  works: {},
  rooms: {},
  stock: {},
  music: true,
  log: [],
  stats: { built: 0, drawn: 0, maxPop: 0, won: 0, lost: 0 },
});

/** できごとを ひかえに のこす。レポートを 書く ときの 下じきに なる。 */
export const LOG_MAX = 30;
export const addLog = (state: MachiState, text: string): void => {
  state.log.unshift({ at: Date.now(), text });
  if (state.log.length > LOG_MAX) state.log.length = LOG_MAX;
};

/** 工事の ひかえの 鍵。まちと マスで 1つ。 */
export const workKey = (cityId: string, tile: number): string => `${cityId}:${tile}`;

/** そのマスは まだ 工事ちゅうか。 */
export const isWorking = (state: MachiState, cityId: string, tile: number): boolean =>
  (state.works[workKey(cityId, tile)] ?? 0) > Date.now();

/**
 * 工事の すすみ ぐあい（0〜1）。できあがって いれば 1。
 *
 * かかる 時間は ねだんから 決まるので、できあがる 時こく 1つから 逆に たどれる。
 */
export const workProgress = (state: MachiState, cityId: string, tile: number): number => {
  const end = state.works[workKey(cityId, tile)];
  if (!end) return 1;
  const id = tilesOf(state, cityId)[tile];
  const span = workMs(id ? buildingById(id)?.cost ?? 0 : 0);
  if (span <= 0) return 1;
  const left = end - Date.now();
  if (left <= 0) return 1;
  return Math.max(0, Math.min(1, 1 - left / span));
};

/** できあがった ものの 鍵を 返す（ひかえからは 消さない）。 */
export const finishedWorks = (state: MachiState): string[] => {
  const now = Date.now();
  return Object.keys(state.works).filter((k) => state.works[k] <= now);
};

/** そのまちの ごばん。まだ 無ければ つくる。 */
export const tilesOf = (state: MachiState, cityId: string): (string | null)[] => {
  const got = state.tiles[cityId];
  if (got) return got;
  const made = new Array<string | null>(TILES).fill(null);
  state.tiles[cityId] = made;
  return made;
};

/** おうちの 中。まだ 無ければ つくる。 */
export const roomOf = (state: MachiState, cityId: string, tile: number): (string | null)[] => {
  const key = workKey(cityId, tile);
  const got = state.rooms[key];
  if (got) return got;
  const made = new Array<string | null>(ROOM_SLOTS).fill(null);
  state.rooms[key] = made;
  return made;
};

/** そのまちの 家具が 生む コイン（10びょうあたり）。 */
export const furnitureCoin = (state: MachiState, cityId: string): number => {
  let sum = 0;
  for (const [key, slots] of Object.entries(state.rooms)) {
    if (!key.startsWith(`${cityId}:`)) continue;
    for (const id of slots) {
      if (id) sum += furnitureById(id)?.coin ?? 0;
    }
  }
  return sum;
};

/** そのまちの じんこう（建てた ものに すめる 人の かず）。 */
export const popOfCity = (state: MachiState, cityId: string): number => {
  let sum = 0;
  // 工事ちゅうの ものは まだ かぞえない。できあがる のを 待つ ことに 意味が 出る。
  tilesOf(state, cityId).forEach((id, tile) => {
    if (id && !isWorking(state, cityId, tile)) sum += buildingById(id)?.pop ?? 0;
  });
  return sum;
};

/** せかいの じんこう。これが このゲームの 点になる。 */
export const worldPop = (state: MachiState): number => {
  let sum = 0;
  for (const city of CITIES) sum += popOfCity(state, city.id);
  return sum;
};

/** そのまちに すんでいる キャラ。 */
export const residentsOf = (people: readonly Person[], cityId: string): readonly Person[] =>
  people.filter((p) => p.city === cityId);

/**
 * 10びょうに はいる コイン。
 *
 * すんでいる キャラ1人ごとに、そのまちの ぶんが RESIDENT_BONUS だけ ふえる。
 * かいた キャラが ただの かざりに ならないように、もうけに つなげてある。
 */
export const incomePer10s = (state: MachiState, people: readonly Person[]): number => {
  let sum = 0;
  for (const city of CITIES) {
    let base = 0;
    tilesOf(state, city.id).forEach((id, tile) => {
      if (id && !isWorking(state, city.id, tile)) base += buildingById(id)?.coin ?? 0;
    });
    base += furnitureCoin(state, city.id);
    if (base === 0) continue;
    sum += base * (1 + RESIDENT_BONUS * residentsOf(people, city.id).length);
  }
  return sum;
};

/** じんこうが とどいて、まだ ひらいていない まち。 */
export const cityToOpen = (state: MachiState, pop: number): string | null => {
  for (const city of CITIES) {
    if (!state.opened.includes(city.id) && pop >= city.needPop) return city.id;
  }
  return null;
};

export const serialize = (state: MachiState): string => JSON.stringify(state);

/** 保存から もどす。開けなければ null。 */
export const deserialize = (raw: string): MachiState | null => {
  try {
    const got = JSON.parse(raw) as Partial<MachiState> | null;
    if (!got || got.version !== 1) return null;
    const state: MachiState = { ...newState(), ...got };

    // ごばんは かたちを 見て なおす。マスの かずが 合わない 保存（ごばんを ひろげた
    // ときの もの）も、ある ぶんだけ 入れて のこりは 空に する。
    const tiles: Record<string, (string | null)[]> = {};
    const raws = (got.tiles ?? {}) as Record<string, unknown>;
    for (const city of CITIES) {
      const board = new Array<string | null>(TILES).fill(null);
      const src = raws[city.id];
      if (Array.isArray(src)) {
        for (let i = 0; i < Math.min(TILES, src.length); i++) {
          const id = src[i];
          if (typeof id === 'string' && BUILDINGS.some((b) => b.id === id)) board[i] = id;
        }
      }
      tiles[city.id] = board;
    }
    state.tiles = tiles;

    state.opened = Array.isArray(got.opened)
      ? CITIES.filter((c) => got.opened?.includes(c.id)).map((c) => c.id)
      : [CITIES[0].id];
    if (!state.opened.includes(CITIES[0].id)) state.opened.unshift(CITIES[0].id);
    if (!state.opened.includes(state.here)) state.here = CITIES[0].id;
    if (typeof state.coins !== 'number' || !Number.isFinite(state.coins)) state.coins = START_COINS;

    // 事件・ぶき・レポートより まえの 保存にも、無い 欄が ある。欄が 1つ 欠けた
    // だけで 開けなくなる 形には しない。
    if (!state.weapons || typeof state.weapons !== 'object') state.weapons = {};

    // 工事の ひかえ。たてものが 無い マスの ぶんは 捨て、先の 時こくは 切りつめる
    // （端末の 時計が ずれて いても、いつまでも 工事ちゅうに ならないように）。
    const works: Record<string, number> = {};
    const now = Date.now();
    for (const [key, end] of Object.entries(got.works ?? {})) {
      if (typeof end !== 'number' || !Number.isFinite(end)) continue;
      const [cityId, tileText] = key.split(':');
      const tile = Number(tileText);
      if (!CITIES.some((c) => c.id === cityId) || !Number.isInteger(tile)) continue;
      const id = tiles[cityId]?.[tile];
      if (!id) continue;
      works[key] = Math.min(end, now + workMs(buildingById(id)?.cost ?? 0));
    }
    state.works = works;

    // おうちの 中。たてものが 無く なった ところの ぶんは 捨てる。
    const rooms: Record<string, (string | null)[]> = {};
    for (const [key, slots] of Object.entries(got.rooms ?? {})) {
      if (!Array.isArray(slots)) continue;
      const [cityId, tileText] = key.split(':');
      const tile = Number(tileText);
      if (!tiles[cityId]?.[tile]) continue;
      const box = new Array<string | null>(ROOM_SLOTS).fill(null);
      for (let i = 0; i < Math.min(ROOM_SLOTS, slots.length); i++) {
        const id = slots[i];
        if (typeof id === 'string' && furnitureById(id)) box[i] = id;
      }
      rooms[key] = box;
    }
    state.rooms = rooms;

    // もちもの。知らない もの・おかしな かずは 捨てる。
    const stock: Record<string, number> = {};
    for (const [id, n] of Object.entries(got.stock ?? {})) {
      if (!furnitureById(id) || typeof n !== 'number' || !Number.isFinite(n)) continue;
      const count = Math.max(0, Math.floor(n));
      if (count > 0) stock[id] = count;
    }
    state.stock = stock;
    if (typeof state.music !== 'boolean') state.music = true;
    if (!Array.isArray(state.log)) state.log = [];
    state.log = state.log
      .filter((e) => e && typeof e.text === 'string' && typeof e.at === 'number')
      .slice(0, LOG_MAX);
    const stats = state.stats as Partial<MachiState['stats']> | undefined;
    state.stats = {
      built: stats?.built ?? 0,
      drawn: stats?.drawn ?? 0,
      maxPop: stats?.maxPop ?? 0,
      won: stats?.won ?? 0,
      lost: stats?.lost ?? 0,
    };
    return state;
  } catch {
    return null;
  }
};

/** 点の ならびが 16×16 の かたちか。ちがえば 空の 絵に する。 */
const fixDots = (dots: unknown): string => {
  if (typeof dots !== 'string') return blankDots();
  const cleaned = dots.replace(/[^0-9a-f.]/g, '.');
  if (cleaned.length === DOT * DOT) return cleaned;
  return (cleaned + blankDots()).slice(0, DOT * DOT);
};

export const serializePeople = (people: readonly Person[]): string =>
  JSON.stringify({ version: 1, people: [...people] } satisfies PeopleSave);

/** キャラの 保存から もどす。開けなければ null。 */
export const deserializePeople = (raw: string): Person[] | null => {
  try {
    const got = JSON.parse(raw) as Partial<PeopleSave> | null;
    if (!got || got.version !== 1 || !Array.isArray(got.people)) return null;
    return got.people.slice(0, PEOPLE_MAX).map((p, i) => ({
      id: typeof p?.id === 'string' && p.id ? p.id : `p${i}`,
      name: typeof p?.name === 'string' && p.name ? p.name.slice(0, 6) : 'なまえ',
      dots: fixDots(p?.dots),
      city: typeof p?.city === 'string' && CITIES.some((c) => c.id === p.city) ? p.city : null,
      weapon: typeof p?.weapon === 'string' ? p.weapon : null,
    }));
  } catch {
    return null;
  }
};

/** 新しい キャラの 番号。すでに いる 番号と かぶらせない。 */
export const nextPersonId = (people: readonly Person[]): string => {
  let n = people.length + 1;
  while (people.some((p) => p.id === `p${n}`)) n++;
  return `p${n}`;
};
