'use strict';
/* The smallest file each of the map's newer packs accepts, by its published name. */
const data = 'A'.repeat(600), box = [0, 0, 1, 1], mime = 'image/webp';
module.exports = {
  mg: { v: 1, n: 101, h: 'abc', g: Array(101).fill(0), m: Array(101).fill(''), a: {} },
  rl: { v: 1, w: 1, h: 1, b: box, mime, data },
  rw: { v: 1, w: 1, h: 1, b: box, mime, data },
  rd: { v: 1, r: [[1, [0, 0, 1, 1]]] },
  rm: { v: 1, q: 1000, eras: ['a'], src: {}, arcs: [[0, 0, 1, 1]], maps: [{ id: 'a', e: 0, t: 'a', b: [], r: [] }] },
  em: { v: 1, q: 1000, eras: ['a'], src: {}, arcs: [[0, 0, 1, 1]], maps: [{ id: 'a', e: 0, t: 'a', b: [], r: [], u: [1, 0, 0, 1] }] },
  mi: { v: 1, w: 1, h: 1, mime, big: 1, small: 1, foot: [0, 0], cells: ['a'], data },
  me: { v: 1, n: 101, h: 'abc', at: [], e: [{ id: 'a', k: 'a', t: 'a' }], x: [] },
};
