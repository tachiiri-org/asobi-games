// せかいの まち の 絵。
//
// 絵は ぜんぶ ここで canvas に 描く。外から 画像も CSS も 読まない。
// たてものは 1つずつ 描き分けず、形（shape）ごとに 1つの 描き方を 持つ——まちを
// 足すのが データ1行で 済むのは、ここを 形で まとめてあるから。
//
// キャラは 自分で かいた 16×16 の 点。毎コマ 256の 点を 置き直すと おもいので、
// 1人ぶんを 小さな canvas に 焼いて おいて、それを 貼る。

import { COLS, DOT, LAND, PALETTE, ROOM_SLOTS, ROWS, buildingById, furnitureById } from './data';
import type { Building, City, Furniture, Person } from './types';

export type Layout = {
  readonly skyH: number;
  readonly gridTop: number;
  readonly padX: number;
  readonly tileW: number;
  readonly tileH: number;
  readonly streetTop: number;
};

export const layoutOf = (w: number, h: number): Layout => {
  const padX = Math.round(w * 0.03) + 4;
  const skyH = Math.round(h * 0.24);
  const gridTop = skyH + 8;
  const tileH = Math.max(18, Math.round((h - gridTop - h * 0.26) / ROWS));
  return {
    skyH, gridTop, padX,
    tileW: (w - padX * 2) / COLS,
    tileH,
    streetTop: gridTop + tileH * ROWS + 6,
  };
};

/** どの マスを さわったか。ごばんの そとなら null。 */
export const tileAt = (lay: Layout, x: number, y: number): number | null => {
  const col = Math.floor((x - lay.padX) / lay.tileW);
  const row = Math.floor((y - lay.gridTop) / lay.tileH);
  if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return null;
  return row * COLS + col;
};

/** かいた キャラを 小さな canvas に 焼いて おく 置き場。mount ごとに 1つ 持つ。 */
export type SpriteCache = {
  readonly get: (dots: string) => HTMLCanvasElement | null;
  readonly clear: () => void;
};

export const createSpriteCache = (): SpriteCache => {
  const made = new Map<string, HTMLCanvasElement>();
  return {
    get: (dots) => {
      const hit = made.get(dots);
      if (hit) return hit;
      const cv = document.createElement('canvas');
      cv.width = DOT;
      cv.height = DOT;
      const g = cv.getContext('2d');
      if (!g) return null;
      for (let i = 0; i < DOT * DOT; i++) {
        const ch = dots[i];
        if (!ch || ch === '.') continue;
        const color = PALETTE[parseInt(ch, 16)];
        if (!color) continue;
        g.fillStyle = color;
        g.fillRect(i % DOT, Math.floor(i / DOT), 1, 1);
      }
      // 置きすぎないように、ふるい ぶんから 捨てる。かける のは 24人までなので、
      // ここまで 溜まるのは「かきなおし」を 何回も した ときだけ。
      if (made.size > 48) made.delete(made.keys().next().value as string);
      made.set(dots, cv);
      return cv;
    },
    clear: () => made.clear(),
  };
};

/** キャラを 貼る。size は 画面での よこ幅。 */
export const drawPerson = (
  g: CanvasRenderingContext2D, cache: SpriteCache, person: Person,
  cx: number, baseY: number, size: number, flip: boolean,
): void => {
  const sprite = cache.get(person.dots);
  g.save();
  g.fillStyle = 'rgba(0,0,0,.18)';
  g.beginPath();
  g.ellipse(cx, baseY, size * 0.34, size * 0.11, 0, 0, Math.PI * 2);
  g.fill();
  if (sprite) {
    g.imageSmoothingEnabled = false;
    g.translate(cx, baseY - size);
    if (flip) g.scale(-1, 1);
    g.drawImage(sprite, -size / 2, 0, size, size);
  }
  g.restore();
};

const windows = (
  g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, lit: boolean,
): void => {
  const cols = Math.max(1, Math.round(w / 12));
  const rows = Math.max(1, Math.round(h / 14));
  const cw = w / (cols * 2 + 1);
  const ch = h / (rows * 2 + 1);
  g.fillStyle = lit ? '#fde68a' : '#bfdbfe';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      g.fillRect(x + cw * (c * 2 + 1), y + ch * (r * 2 + 1), cw, ch);
    }
  }
};

/**
 * たてものを 1つ 描く。(cx, baseY) が 足もと、w が よこ幅。
 *
 * たかい ものは うしろの 列に かぶる。列を おくから 手前へ 描いて いるので、
 * かぶって も 手前が 上に なる（それで まちが こんでいる ように 見える）。
 */
export const drawBuilding = (
  g: CanvasRenderingContext2D, b: Building, cx: number, baseY: number, w: number,
): void => {
  g.save();
  g.fillStyle = 'rgba(0,0,0,.16)';
  g.beginPath();
  g.ellipse(cx, baseY, w * 0.46, w * 0.11, 0, 0, Math.PI * 2);
  g.fill();

  // どの まちでも たてものが じめんから 浮いて 見えるように、こい ふちを つける。
  // 色だけに たよると、じめんと 近い 色の たてものが とけて 見えなくなる。
  g.strokeStyle = 'rgba(0,0,0,.5)';
  g.lineWidth = Math.max(1.5, w * 0.05);
  let markY = baseY - w;

  if (b.shape === 'box') {
    const h = w * 0.85;
    const x = cx - w / 2;
    const y = baseY - h;
    g.fillStyle = b.body;
    g.fillRect(x, y, w, h);
    g.strokeRect(x, y, w, h);
    windows(g, x + w * 0.1, y + h * 0.12, w * 0.8, h * 0.55, false);
    g.fillStyle = b.roof;
    g.beginPath();
    g.moveTo(x - w * 0.08, y);
    g.lineTo(cx, y - w * 0.4);
    g.lineTo(x + w * 1.08, y);
    g.closePath();
    g.fill();
    g.stroke();
    markY = y - w * 0.46;
  } else if (b.shape === 'tower') {
    // たかさは よこ幅の 1.45ばい まで。これ以上 のばすと、うしろの 列が
    // ぜんぶ 隠れて、ごばんが 見えなくなる。
    const h = w * 1.45;
    const tw = w * 0.52;
    const x = cx - tw / 2;
    const y = baseY - h;
    g.fillStyle = b.body;
    g.beginPath();
    g.moveTo(x - w * 0.12, baseY);
    g.lineTo(x + tw * 0.14, y);
    g.lineTo(x + tw * 0.86, y);
    g.lineTo(x + tw + w * 0.12, baseY);
    g.closePath();
    g.fill();
    g.stroke();
    windows(g, x + tw * 0.2, y + h * 0.1, tw * 0.6, h * 0.7, true);
    g.fillStyle = b.roof;
    g.beginPath();
    g.moveTo(x + tw * 0.1, y);
    g.lineTo(cx, y - w * 0.45);
    g.lineTo(x + tw * 0.9, y);
    g.closePath();
    g.fill();
    markY = y - w * 0.5;
  } else if (b.shape === 'dome') {
    const h = w * 0.58;
    const x = cx - w / 2;
    const y = baseY - h;
    g.fillStyle = b.body;
    g.fillRect(x, y, w, h);
    g.strokeRect(x, y, w, h);
    g.fillStyle = b.roof;
    g.beginPath();
    g.ellipse(cx, y, w * 0.5, w * 0.5, 0, Math.PI, 0);
    g.fill();
    g.stroke();
    g.fillStyle = b.body;
    for (const dx of [-w * 0.42, w * 0.42]) {
      g.beginPath();
      g.ellipse(cx + dx, y + h * 0.1, w * 0.12, w * 0.3, 0, Math.PI, 0);
      g.fill();
    }
    markY = y - w * 0.56;
  } else if (b.shape === 'pyramid') {
    const h = w * 0.8;
    g.fillStyle = b.body;
    g.beginPath();
    g.moveTo(cx - w * 0.6, baseY);
    g.lineTo(cx, baseY - h);
    g.lineTo(cx + w * 0.6, baseY);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = b.roof;
    g.beginPath();
    g.moveTo(cx, baseY - h);
    g.lineTo(cx + w * 0.6, baseY);
    g.lineTo(cx + w * 0.2, baseY);
    g.closePath();
    g.fill();
    markY = baseY - h - w * 0.12;
  } else if (b.shape === 'tent') {
    const h = w * 0.7;
    g.fillStyle = b.body;
    g.beginPath();
    g.moveTo(cx - w * 0.55, baseY);
    g.lineTo(cx, baseY - h);
    g.lineTo(cx + w * 0.55, baseY);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = b.roof;
    g.beginPath();
    g.moveTo(cx - w * 0.14, baseY);
    g.lineTo(cx, baseY - h * 0.62);
    g.lineTo(cx + w * 0.14, baseY);
    g.closePath();
    g.fill();
    markY = baseY - h - w * 0.1;
  } else if (b.shape === 'flat') {
    const h = w * 0.36;
    const x = cx - w * 0.5;
    const y = baseY - h;
    g.fillStyle = b.body;
    g.fillRect(x, y, w, h);
    g.strokeRect(x, y, w, h);
    g.fillStyle = b.roof;
    g.fillRect(x, y - h * 0.3, w, h * 0.3);
    g.strokeRect(x, y - h * 0.3, w, h * 0.3);
    markY = y - h * 0.4;
  } else if (b.shape === 'wall') {
    const h = w * 0.55;
    const x = cx - w * 0.5;
    const y = baseY - h;
    g.fillStyle = b.body;
    g.fillRect(x, y, w, h);
    g.strokeRect(x, y, w, h);
    g.fillStyle = b.roof;
    for (let i = 0; i < 4; i++) {
      g.fillRect(x + (w / 4) * i, y - h * 0.22, w * 0.15, h * 0.22);
      g.strokeRect(x + (w / 4) * i, y - h * 0.22, w * 0.15, h * 0.22);
    }
    markY = y - h * 0.3;
  } else {
    // tree
    const h = w * 0.95;
    g.fillStyle = b.body;
    g.fillRect(cx - w * 0.07, baseY - h * 0.55, w * 0.14, h * 0.55);
    g.fillStyle = b.roof;
    g.beginPath();
    g.arc(cx, baseY - h * 0.68, w * 0.34, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    markY = baseY - h * 0.68 - w * 0.4;
  }

  if (b.mark) {
    g.font = `${Math.round(w * 0.4)}px system-ui,"Apple Color Emoji","Segoe UI Emoji",sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillText(b.mark, cx, markY);
  }
  g.restore();
};

/**
 * 工事ちゅうの たてもの。
 *
 * できあがった 絵を、下から すすみ ぐあいの ぶんだけ 見せる（上を 切ってしまう）。
 * そこに 足場と クレーンと ものさしを かぶせると、「いま つくっている」のが
 * ひとめで 分かる。絵は たてもの ごとに 用意しないので、たてものが ふえても
 * ここは 変わらない。
 */
export const drawWork = (
  g: CanvasRenderingContext2D, b: Building,
  cx: number, baseY: number, w: number, prog: number, t: number, leftSec = 0,
): void => {
  const top = w * 2.4;

  g.save();
  g.beginPath();
  g.rect(cx - w * 1.3, baseY - top * prog, w * 2.6, top * prog + 1);
  g.clip();
  drawBuilding(g, b, cx, baseY, w);
  g.restore();

  // 足場。できて いく ぶんだけ のびる。
  const poleH = Math.max(w * 0.5, top * prog + w * 0.25);
  g.save();
  g.strokeStyle = '#b45309';
  g.lineWidth = Math.max(1.5, w * 0.06);
  g.beginPath();
  for (const dx of [-w * 0.6, w * 0.6]) {
    g.moveTo(cx + dx, baseY);
    g.lineTo(cx + dx, baseY - poleH);
  }
  for (const f of [0.35, 0.72]) {
    g.moveTo(cx - w * 0.6, baseY - poleH * f);
    g.lineTo(cx + w * 0.6, baseY - poleH * f);
  }
  g.stroke();

  // クレーン。うでが ゆっくり ふれる。
  const mastX = cx + w * 0.85;
  const mastTop = baseY - poleH - w * 0.5;
  g.strokeStyle = '#eab308';
  g.beginPath();
  g.moveTo(mastX, baseY);
  g.lineTo(mastX, mastTop);
  const armX = mastX - w * (0.8 + Math.sin(t * 1.3) * 0.25);
  g.lineTo(armX, mastTop + w * 0.12);
  g.stroke();
  g.beginPath();
  g.moveTo(armX, mastTop + w * 0.12);
  g.lineTo(armX, mastTop + w * 0.55);
  g.stroke();
  g.fillStyle = '#eab308';
  g.fillRect(armX - w * 0.1, mastTop + w * 0.55, w * 0.2, w * 0.18);

  // ものさし。あと どれだけで できるか。
  const barW = w * 1.2;
  const barY = baseY - poleH - w * 0.95;
  g.fillStyle = 'rgba(255,255,255,.9)';
  g.fillRect(cx - barW / 2, barY, barW, w * 0.18);
  g.fillStyle = '#f59e0b';
  g.fillRect(cx - barW / 2, barY, barW * prog, w * 0.18);
  g.strokeStyle = 'rgba(0,0,0,.5)';
  g.lineWidth = 1;
  g.strokeRect(cx - barW / 2, barY, barW, w * 0.18);

  // あと なんびょうか。ごばんを さわらなくても 分かるように、ものさしの すぐ 上に。
  if (leftSec > 0 && w > 26) {
    g.font = `bold ${Math.round(w * 0.3)}px 'Hiragino Maru Gothic ProN',system-ui,sans-serif`;
    g.textAlign = 'center';
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(0,0,0,.6)';
    g.strokeText(`${leftSec}`, cx, barY - w * 0.08);
    g.fillStyle = '#fff';
    g.fillText(`${leftSec}`, cx, barY - w * 0.08);
  }

  // 足もとの ほこり。ふわっと ふくらんで 消える。
  for (let i = 0; i < 3; i++) {
    const phase = (t * 0.9 + i * 0.33) % 1;
    g.globalAlpha = (1 - phase) * 0.45;
    g.fillStyle = '#fef3c7';
    g.beginPath();
    g.arc(cx + (i - 1) * w * 0.42, baseY - phase * w * 0.3, w * (0.08 + phase * 0.12), 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  g.restore();

  g.font = `${Math.round(w * 0.42)}px system-ui,"Apple Color Emoji","Segoe UI Emoji",sans-serif`;
  g.textAlign = 'center';
  g.fillText('🚧', cx - w * 0.78, baseY);
  // はたらいて いる 人。上下に はねる。
  g.fillText('👷', cx + w * 0.34, baseY - Math.abs(Math.sin(t * 4)) * w * 0.22);
};

/**
 * すんで いる 人の いま。
 *
 * 道を 歩くだけだと、おうちが ただの 絵に なる。ときどき 入って、しばらくして
 * 出てくる ように した。どの おうちに 入るかは 時間から 決まる（覚えて おく もの
 * を ふやさない）ので、絵を 描く 側も、へやの 中を 見る 側も、同じ 答えに なる。
 */
export type Spot = {
  readonly index: number;
  readonly person: Person;
  readonly mode: 'road' | 'enter' | 'inside' | 'exit';
  /** 行き先の マス。道を 歩いて いる あいだは -1。 */
  readonly tile: number;
  /** 入る・出る とちゅうの すすみ ぐあい（0〜1）。 */
  readonly f: number;
};

export const residentSpots = (
  residents: readonly Person[], homes: readonly number[], t: number,
): Spot[] => residents.map((person, index) => {
  if (homes.length === 0) return { index, person, mode: 'road' as const, tile: -1, f: 0 };
  const period = 26 + (index % 5) * 6;
  const at = t + index * 9;
  const cycle = Math.floor(at / period);
  const ph = (at % period) / period;
  const tile = homes[(index + cycle) % homes.length];
  if (ph < 0.55) return { index, person, mode: 'road' as const, tile: -1, f: 0 };
  if (ph < 0.62) return { index, person, mode: 'enter' as const, tile, f: (ph - 0.55) / 0.07 };
  if (ph < 0.9) return { index, person, mode: 'inside' as const, tile, f: 1 };
  return { index, person, mode: 'exit' as const, tile, f: 1 - (ph - 0.9) / 0.1 };
});

export type CityView = {
  readonly city: City;
  readonly tiles: readonly (string | null)[];
  readonly residents: readonly Person[];
  readonly selected: number | null;
  /** そのマスの 工事の すすみ ぐあい（0〜1）。1 なら できあがり。 */
  readonly progress?: (tile: number) => number;
  /** そのマスの 工事の のこり びょうすう。 */
  readonly leftSec?: (tile: number) => number;
  /** うごきの もと（びょう）。歩く いちと ゆれに つかう。 */
  readonly t: number;
  /** 事件の しるし。出ている あいだ、まちの 上に 大きく 出す。 */
  readonly alarm?: string | null;
  /** おまつり中の かいじょうの マス。はなびが 上がる。 */
  readonly party?: number | null;
};

/** まちを 1まい 描く。 */
export const drawCity = (
  g: CanvasRenderingContext2D, w: number, h: number, cache: SpriteCache, view: CityView,
): void => {
  const lay = layoutOf(w, h);
  const { city } = view;

  const sky = g.createLinearGradient(0, 0, 0, lay.skyH + 20);
  sky.addColorStop(0, city.sky[0]);
  sky.addColorStop(1, city.sky[1]);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, lay.skyH + 20);

  // おひさまと くも。くもは ゆっくり ながれる。
  g.fillStyle = 'rgba(255,255,255,.85)';
  for (let i = 0; i < 3; i++) {
    const cx = ((view.t * (6 + i * 3) + i * 180) % (w + 120)) - 60;
    const cy = 16 + i * 18;
    for (const [dx, r] of [[-14, 10], [0, 14], [15, 9]] as const) {
      g.beginPath();
      g.arc(cx + dx, cy, r, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.fillStyle = 'rgba(253,224,71,.95)';
  g.beginPath();
  g.arc(w - 36, 26, 16, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = city.ground;
  g.fillRect(0, lay.skyH, w, h - lay.skyH);

  // ごばん。先に ゆかを ぜんぶ 描く（あとの 列の ゆかが、前の 列の たてものを
  // 消さないように）。
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = lay.padX + c * lay.tileW;
      const y = lay.gridTop + r * lay.tileH;
      g.fillStyle = (r + c) % 2 === 0 ? city.ground2 : city.ground;
      g.fillRect(x, y, lay.tileW, lay.tileH);
      g.strokeStyle = 'rgba(0,0,0,.08)';
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, y + 0.5, lay.tileW - 1, lay.tileH - 1);
    }
  }

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const id = view.tiles[r * COLS + c];
      if (!id) continue;
      const b = buildingById(id);
      if (!b) continue;
      // うしろの 列ほど 小さく 描く。遠くに 見えるのと、手前に 隠れにくく なるのと、
      // ねらいは 2つ ある。
      // しき地。たてものの 足もとを 1だん 明るく して、じめんと 切りはなす。
      const px = lay.padX + c * lay.tileW;
      const py = lay.gridTop + r * lay.tileH;
      g.fillStyle = 'rgba(255,255,255,.3)';
      g.fillRect(px + 2, py + 2, lay.tileW - 4, lay.tileH - 4);
      const cx = lay.padX + (c + 0.5) * lay.tileW;
      const baseY = lay.gridTop + (r + 1) * lay.tileH;
      const bw = lay.tileW * (0.62 + r * 0.06);
      const prog = view.progress ? view.progress(r * COLS + c) : 1;
      if (prog < 1) {
        const left = view.leftSec ? view.leftSec(r * COLS + c) : 0;
        drawWork(g, b, cx, baseY, bw, prog, view.t, left);
      }
      else drawBuilding(g, b, cx, baseY, bw);
    }
  }

  // えらんだ マスの わく。たてものの あとに 描く——先に 描くと、手前の 列の
  // たてものに 隠れて、どこを えらんだのか 見えなくなる。
  if (view.selected !== null) {
    const c = view.selected % COLS;
    const r = Math.floor(view.selected / COLS);
    g.save();
    g.strokeStyle = '#f59e0b';
    g.lineWidth = 3;
    g.setLineDash([6, 4]);
    g.lineDashOffset = -view.t * 10;
    g.strokeRect(lay.padX + c * lay.tileW + 2, lay.gridTop + r * lay.tileH + 2, lay.tileW - 4, lay.tileH - 4);
    g.restore();
  }

  // どうろ。すんでいる キャラが ここを 歩く。
  const roadH = h - lay.streetTop;
  g.fillStyle = '#4b5563';
  g.fillRect(0, lay.streetTop, w, roadH);
  g.fillStyle = '#6b7280';
  g.fillRect(0, lay.streetTop, w, 3);
  g.strokeStyle = '#fde68a';
  g.lineWidth = 3;
  g.setLineDash([14, 12]);
  g.beginPath();
  g.moveTo(0, lay.streetTop + roadH * 0.52);
  g.lineTo(w, lay.streetTop + roadH * 0.52);
  g.stroke();
  g.setLineDash([]);

  const size = Math.min(40, Math.max(22, roadH * 0.42));
  // 入れる おうち（できあがって いる ものだけ）。
  const homes: number[] = [];
  view.tiles.forEach((id, i) => {
    if (id && (!view.progress || view.progress(i) >= 1)) homes.push(i);
  });

  for (const spot of residentSpots(view.residents, homes, view.t)) {
    const i = spot.index;
    const lane = i % 2;
    const speed = 16 + (i % 5) * 5;
    // はしまで 行ったら むきを かえて もどる。はしで 消えて 反対から 出てくる
    // 作りだと、「いなく なった」と 見える。いつでも まちの 中に いる ように する。
    const range = Math.max(40, w - size);
    const cycle = (view.t * speed + i * 97) % (range * 2);
    const goingRight = cycle < range;
    const roadX = (goingRight ? cycle : range * 2 - cycle) + size / 2;
    const roadY = lay.streetTop + roadH * (lane === 0 ? 0.46 : 0.96) - 2;
    const bob = Math.abs(Math.sin((view.t * speed) / 9 + i)) * 3;

    if (spot.mode === 'road') {
      drawPerson(g, cache, spot.person, roadX, roadY - bob, size, !goingRight);
      continue;
    }

    const c = spot.tile % COLS;
    const r = Math.floor(spot.tile / COLS);
    const doorX = lay.padX + (c + 0.5) * lay.tileW;
    const doorY = lay.gridTop + (r + 1) * lay.tileH;
    const bw = lay.tileW * (0.62 + r * 0.06);

    if (spot.mode === 'inside') {
      // まどから 顔を 出す。だれが どの おうちに いるかが 分かる。
      const wx = doorX;
      const wy = doorY - bw * 0.62;
      const ws = bw * 0.46;
      g.save();
      g.fillStyle = '#fde68a';
      g.strokeStyle = 'rgba(0,0,0,.5)';
      g.lineWidth = 2;
      g.fillRect(wx - ws / 2, wy - ws / 2, ws, ws);
      g.strokeRect(wx - ws / 2, wy - ws / 2, ws, ws);
      g.beginPath();
      g.rect(wx - ws / 2 + 2, wy - ws / 2 + 2, ws - 4, ws - 4);
      g.clip();
      drawPerson(g, cache, spot.person, wx, wy + ws * 0.55, ws * 0.95, false);
      g.restore();
      continue;
    }

    // 入る とちゅう・出る とちゅう。道と げんかんの あいだを すべる。
    const f = spot.f;
    drawPerson(
      g, cache, spot.person,
      roadX + (doorX - roadX) * f,
      roadY + (doorY - roadY) * f - bob * (1 - f),
      size * (1 - f * 0.45),
      !goingRight,
    );
  }

  // おまつり中の かいじょう。はなびと ちょうちんで、どこで やって いるか 分かる。
  if (view.party !== null && view.party !== undefined) {
    const c = view.party % COLS;
    const r = Math.floor(view.party / COLS);
    const px = lay.padX + (c + 0.5) * lay.tileW;
    const py = lay.gridTop + (r + 1) * lay.tileH;
    const bw = lay.tileW * (0.62 + r * 0.06);
    g.save();
    g.globalAlpha = 0.35 + Math.abs(Math.sin(view.t * 3)) * 0.3;
    g.fillStyle = '#fde68a';
    g.beginPath();
    g.arc(px, py - bw * 0.5, bw * 1.1, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    g.font = `${Math.round(bw * 0.7)}px system-ui,"Apple Color Emoji","Segoe UI Emoji",sans-serif`;
    g.textAlign = 'center';
    g.fillText('🎆', px, py - bw * 1.25 - Math.abs(Math.sin(view.t * 2.5)) * bw * 0.25);
    g.restore();
  }

  // 事件。まちの 上に かぶせる。赤い ふちと、ゆれる しるしで「ふつうでは ない」のを
  // ひとめで 分かるように する。
  if (view.alarm) {
    const edge = g.createLinearGradient(0, 0, 0, h);
    edge.addColorStop(0, 'rgba(220,38,38,.45)');
    edge.addColorStop(0.5, 'rgba(220,38,38,0)');
    edge.addColorStop(1, 'rgba(220,38,38,.45)');
    g.fillStyle = edge;
    g.fillRect(0, 0, w, h);
    g.save();
    g.translate(w / 2 + Math.sin(view.t * 9) * 2.5, lay.skyH + 14 + Math.sin(view.t * 6) * 2);
    g.font = `${Math.round(w * 0.2)}px system-ui,"Apple Color Emoji","Segoe UI Emoji",sans-serif`;
    g.textAlign = 'center';
    g.fillText(view.alarm, 0, 0);
    g.restore();
  }

  if (view.residents.length === 0) {
    g.font = `bold ${Math.round(Math.min(16, w * 0.035))}px 'Hiragino Maru Gothic ProN',system-ui,sans-serif`;
    g.textAlign = 'center';
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(0,0,0,.6)';
    g.strokeText('このまちには まだ だれも いない', w / 2, lay.streetTop + roadH * 0.34);
    g.fillStyle = '#fff';
    g.fillText('このまちには まだ だれも いない', w / 2, lay.streetTop + roadH * 0.34);
  }
};

// ── おうちの なか ───────────────────────────────────────────────────

/** へやの 置き場の ならび（よこ4 × たて3）。絵と、さわった ところの 両方で つかう。 */
const roomBox = (w: number, h: number): {
  pad: number; floorTop: number; slotW: number; slotH: number;
} => {
  const pad = Math.round(w * 0.035);
  const floorTop = Math.round(h * 0.44);
  return {
    pad,
    floorTop,
    slotW: (w - pad * 2) / 4,
    slotH: (h - floorTop - pad * 2) / 3,
  };
};

/** へやの どの 置き場を さわったか。そとなら null。 */
export const roomSlotAt = (w: number, h: number, x: number, y: number): number | null => {
  const box = roomBox(w, h);
  const col = Math.floor((x - box.pad) / box.slotW);
  const row = Math.floor((y - box.floorTop - box.pad) / box.slotH);
  if (col < 0 || col > 3 || row < 0 || row > 2) return null;
  return row * 4 + col;
};

export type RoomView = {
  readonly building: Building;
  readonly cityName: string;
  readonly slots: readonly (string | null)[];
  readonly selected: number | null;
  /** いま 中に いる 人。 */
  readonly inside: readonly Person[];
  readonly t: number;
  /** おみせの とき、たなに ならぶ 売りもの。おうちの ときは 無い。 */
  readonly shopItems?: readonly Furniture[];
  /** おまつり中。ちょうちんと はなびと かみふぶきを 足す。 */
  readonly party?: boolean;
};

/** おうちの 中。かべと ゆかと、置き場の ごばん。 */
export const drawRoom = (
  g: CanvasRenderingContext2D, w: number, h: number, cache: SpriteCache, view: RoomView,
): void => {
  const box = roomBox(w, h);

  // かべ。たてものの 色を うすくして つかう（どの たてものの 中かが 分かる）。
  const wall = g.createLinearGradient(0, 0, 0, box.floorTop);
  wall.addColorStop(0, view.building.body);
  wall.addColorStop(1, '#fffdf7');
  g.fillStyle = wall;
  g.fillRect(0, 0, w, box.floorTop);

  // まど。そとの 空が 見える。
  const ww = w * 0.26;
  const wh = box.floorTop * 0.42;
  const wx = w * 0.62;
  const wy = box.floorTop * 0.22;
  g.fillStyle = '#bae6fd';
  g.fillRect(wx, wy, ww, wh);
  g.strokeStyle = view.building.roof;
  g.lineWidth = 4;
  g.strokeRect(wx, wy, ww, wh);
  g.beginPath();
  g.moveTo(wx + ww / 2, wy);
  g.lineTo(wx + ww / 2, wy + wh);
  g.moveTo(wx, wy + wh / 2);
  g.lineTo(wx + ww, wy + wh / 2);
  g.stroke();

  // ドア。
  const dw = w * 0.14;
  const dh = box.floorTop * 0.5;
  g.fillStyle = '#92400e';
  g.fillRect(w * 0.08, box.floorTop - dh, dw, dh);
  g.fillStyle = '#fbbf24';
  g.beginPath();
  g.arc(w * 0.08 + dw * 0.8, box.floorTop - dh * 0.5, Math.max(2, w * 0.008), 0, Math.PI * 2);
  g.fill();

  // ゆか。
  g.fillStyle = '#c2a06b';
  g.fillRect(0, box.floorTop, w, h - box.floorTop);
  g.strokeStyle = 'rgba(0,0,0,.12)';
  g.lineWidth = 2;
  for (let i = 1; i < 6; i++) {
    g.beginPath();
    g.moveTo((w / 6) * i, box.floorTop);
    g.lineTo((w / 6) * i, h);
    g.stroke();
  }

  // 中に いる 人。かべの 前に 立つ。
  const size = Math.min(44, box.floorTop * 0.42);
  view.inside.slice(0, 5).forEach((person, i) => {
    const x = w * (0.2 + i * 0.16);
    const bob = Math.abs(Math.sin(view.t * 3 + i)) * 3;
    drawPerson(g, cache, person, x, box.floorTop - 2 - bob, size, i % 2 === 1);
  });
  if (view.inside.length === 0) {
    g.font = `bold ${Math.round(Math.min(15, w * 0.034))}px 'Hiragino Maru Gothic ProN',system-ui,sans-serif`;
    g.textAlign = 'center';
    g.fillStyle = 'rgba(120,53,15,.75)';
    g.fillText('いまは だれも いない', w * 0.42, box.floorTop * 0.95);
  }

  // おみせの ときは、置き場では なく たなを 描く。ここでは 置かず、買うだけ。
  if (view.shopItems) {
    view.shopItems.slice(0, ROOM_SLOTS).forEach((item, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = box.pad + col * box.slotW;
      const y = box.floorTop + box.pad + row * box.slotH;
      g.fillStyle = '#92400e';
      g.fillRect(x + 4, y + box.slotH * 0.78, box.slotW - 8, Math.max(3, box.slotH * 0.07));
      g.font = `${Math.round(Math.min(box.slotW, box.slotH) * 0.5)}px system-ui,"Apple Color Emoji","Segoe UI Emoji",sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(item.emoji, x + box.slotW / 2, y + box.slotH * 0.42);
      g.textBaseline = 'alphabetic';
      g.font = `bold ${Math.round(Math.min(13, box.slotW * 0.22))}px 'Hiragino Maru Gothic ProN',system-ui,sans-serif`;
      g.fillStyle = '#78350f';
      g.fillText(`🪙${item.cost}`, x + box.slotW / 2, y + box.slotH * 0.97);
    });
    g.font = `bold ${Math.round(Math.min(16, w * 0.036))}px 'Hiragino Maru Gothic ProN',system-ui,sans-serif`;
    g.textAlign = 'left';
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(255,255,255,.85)';
    g.strokeText(`${view.cityName}の ${view.building.label}`, 10, 22);
    g.fillStyle = '#78350f';
    g.fillText(`${view.cityName}の ${view.building.label}`, 10, 22);
    return;
  }

  // 置き場。空いて いる ところは 点せん、置いて ある ものは 絵文字。
  for (let i = 0; i < ROOM_SLOTS; i++) {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x = box.pad + col * box.slotW;
    const y = box.floorTop + box.pad + row * box.slotH;
    const id = view.slots[i];
    g.save();
    if (i === view.selected) {
      g.strokeStyle = '#f59e0b';
      g.lineWidth = 3;
      g.setLineDash([6, 4]);
      g.lineDashOffset = -view.t * 10;
    } else {
      g.strokeStyle = 'rgba(120,53,15,.35)';
      g.lineWidth = 2;
      g.setLineDash(id ? [] : [5, 5]);
    }
    g.strokeRect(x + 3, y + 3, box.slotW - 6, box.slotH - 6);
    g.restore();
    if (!id) continue;
    const item = furnitureById(id);
    if (!item) continue;
    g.fillStyle = 'rgba(0,0,0,.14)';
    g.beginPath();
    g.ellipse(x + box.slotW / 2, y + box.slotH * 0.86, box.slotW * 0.3, box.slotH * 0.08, 0, 0, Math.PI * 2);
    g.fill();
    g.font = `${Math.round(Math.min(box.slotW, box.slotH) * 0.6)}px system-ui,"Apple Color Emoji","Segoe UI Emoji",sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(item.emoji, x + box.slotW / 2, y + box.slotH * 0.48);
    g.textBaseline = 'alphabetic';
  }

  if (view.party) drawParty(g, w, h, box.floorTop, view.t);

  // どの たてものの 中か。
  g.font = `bold ${Math.round(Math.min(16, w * 0.036))}px 'Hiragino Maru Gothic ProN',system-ui,sans-serif`;
  g.textAlign = 'left';
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(255,255,255,.85)';
  g.strokeText(`${view.cityName}の ${view.building.label}`, 10, 22);
  g.fillStyle = '#78350f';
  g.fillText(`${view.cityName}の ${view.building.label}`, 10, 22);
};

/**
 * おまつりの かざり。
 *
 * ちょうちんを つなぎ、まどの そとに はなびを 上げ、かみふぶきを 降らせる。
 * かいじょうの 絵を 1まい 用意するのでは なく、いつもの へやの 上に かぶせる——
 * 置いた 家具も そのまま 見える ほうが、自分の かいじょうに なる。
 */
const drawParty = (
  g: CanvasRenderingContext2D, w: number, h: number, floorTop: number, t: number,
): void => {
  // はなび（まどの あたり）。
  for (let i = 0; i < 3; i++) {
    const phase = (t * 0.6 + i * 0.37) % 1;
    const cx = w * (0.2 + i * 0.3);
    const cy = floorTop * (0.3 + (i % 2) * 0.18);
    const rad = floorTop * 0.3 * phase;
    g.save();
    g.globalAlpha = (1 - phase) * 0.9;
    g.strokeStyle = ['#fca5a5', '#fde68a', '#a5f3fc'][i];
    g.lineWidth = 3;
    for (let k = 0; k < 10; k++) {
      const a = (Math.PI * 2 * k) / 10;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * rad * 0.45, cy + Math.sin(a) * rad * 0.45);
      g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      g.stroke();
    }
    g.restore();
  }

  // ちょうちん。かべの 上に ひもで つなぐ。
  const lanterns = 7;
  g.strokeStyle = '#78350f';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, floorTop * 0.12);
  g.quadraticCurveTo(w / 2, floorTop * 0.22, w, floorTop * 0.12);
  g.stroke();
  for (let i = 0; i < lanterns; i++) {
    const f = (i + 0.5) / lanterns;
    const x = w * f;
    const y = floorTop * (0.12 + 0.1 * Math.sin(Math.PI * f)) + 10;
    const sway = Math.sin(t * 2 + i) * 2;
    g.fillStyle = i % 2 === 0 ? '#ef4444' : '#fbbf24';
    g.beginPath();
    g.ellipse(x + sway, y + 8, 7, 10, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,.4)';
    g.lineWidth = 1.5;
    g.stroke();
  }

  // かみふぶき。
  for (let i = 0; i < 18; i++) {
    const seed = i * 97;
    const x = ((seed * 13) % 100) / 100 * w;
    const fall = ((t * (30 + (i % 5) * 12) + seed) % (h + 40)) - 20;
    g.save();
    g.translate(x + Math.sin(t * 2 + i) * 6, fall);
    g.rotate(t * 2 + i);
    g.fillStyle = ['#f472b6', '#facc15', '#4ade80', '#38bdf8'][i % 4];
    g.fillRect(-3, -3, 6, 6);
    g.restore();
  }
};

// ── せかいちず ─────────────────────────────────────────────────────

/** 地図の わく。けいど・いどを 画面の 点に する ために つかう。 */
const mapBox = (w: number, h: number): { x: number; y: number; w: number; h: number } => {
  const mw = w - 8;
  // たてに のばす。そのままの わりあいだと 画面の 4わりしか つかわず、まちの 点が
  // かたまって、名前が かさなって 読めない。
  const mh = Math.min(h - 46, mw * (145 / 360) * 1.5);
  return { x: 4, y: 26 + (h - 34 - mh) / 2, w: mw, h: mh };
};

/** けいど・いど → 画面の 点。いどは -60〜85 だけ つかう（そこに まちが ある）。 */
export const mapPoint = (
  w: number, h: number, lon: number, lat: number,
): { x: number; y: number } => {
  const box = mapBox(w, h);
  return {
    x: box.x + ((lon + 180) / 360) * box.w,
    y: box.y + ((85 - lat) / 145) * box.h,
  };
};

export type WorldView = {
  readonly cities: readonly City[];
  readonly opened: readonly string[];
  readonly here: string;
  readonly pop: number;
  readonly t: number;
  /** いま 事件が おきている まち。「！」を 出す。 */
  readonly alarms?: readonly string[];
  /** いま おまつりを やって いる まち。はなびを 出す。 */
  readonly parties?: readonly string[];
};

export const drawWorld = (
  g: CanvasRenderingContext2D, w: number, h: number, view: WorldView,
): void => {
  const sea = g.createLinearGradient(0, 0, 0, h);
  sea.addColorStop(0, '#1e3a8a');
  sea.addColorStop(1, '#0c4a6e');
  g.fillStyle = sea;
  g.fillRect(0, 0, w, h);

  g.fillStyle = '#86efac';
  g.strokeStyle = '#15803d';
  g.lineWidth = 1.5;
  for (const shape of LAND) {
    g.beginPath();
    shape.forEach(([lon, lat], i) => {
      const p = mapPoint(w, h, lon, lat);
      if (i === 0) g.moveTo(p.x, p.y);
      else g.lineTo(p.x, p.y);
    });
    g.closePath();
    g.fill();
    g.stroke();
  }

  g.textAlign = 'center';
  for (const city of view.cities) {
    const p = mapPoint(w, h, city.lon, city.lat);
    const open = view.opened.includes(city.id);
    const here = city.id === view.here;
    if (here) {
      g.strokeStyle = '#fde047';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(p.x, p.y, 11 + Math.sin(view.t * 4) * 2, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.arc(p.x, p.y, 7, 0, Math.PI * 2);
    g.fillStyle = open ? '#ef4444' : '#64748b';
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.stroke();

    // 事件が おきている まちは、点の 上に「！」が はねる。地図を 見れば どこで
    // 何が おきているか 分かる。
    if (view.alarms?.includes(city.id)) {
      const hop = Math.abs(Math.sin(view.t * 5)) * 6;
      g.beginPath();
      g.arc(p.x, p.y - 20 - hop, 9, 0, Math.PI * 2);
      g.fillStyle = '#dc2626';
      g.fill();
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.stroke();
      g.font = `bold 14px 'Hiragino Maru Gothic ProN',system-ui,sans-serif`;
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('!', p.x, p.y - 19 - hop);
      g.textBaseline = 'alphabetic';
    }

    if (view.parties?.includes(city.id)) {
      const hop = Math.abs(Math.sin(view.t * 3)) * 5;
      g.font = `18px system-ui,"Apple Color Emoji","Segoe UI Emoji",sans-serif`;
      g.textAlign = 'center';
      g.fillText('🎆', p.x, p.y - 16 - hop);
    }

    g.font = `bold 11px 'Hiragino Maru Gothic ProN',system-ui,sans-serif`;
    const label = open ? city.name : `🔒 ${city.needPop}人`;
    const ty = city.labelDown ? p.y + 20 : p.y - 12;
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(0,0,0,.75)';
    g.strokeText(label, p.x, ty);
    g.fillStyle = open ? '#fff' : '#cbd5e1';
    g.fillText(label, p.x, ty);
  }

  g.font = `bold 13px 'Hiragino Maru Gothic ProN',system-ui,sans-serif`;
  g.fillStyle = '#fff';
  g.fillText(`せかいの じんこう ${view.pop}人`, w / 2, 20);
  g.font = `11px 'Hiragino Maru Gothic ProN',system-ui,sans-serif`;
  g.fillStyle = '#e0f2fe';
  g.fillText('まちを タップすると いけるよ', w / 2, h - 8);
};

/** 地図の どの まちを さわったか。どれにも 近くなければ null。 */
export const cityAt = (
  w: number, h: number, cities: readonly City[], x: number, y: number,
): City | null => {
  let best: City | null = null;
  let bestD = 20 * 20;
  for (const city of cities) {
    const p = mapPoint(w, h, city.lon, city.lat);
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = city;
    }
  }
  return best;
};
