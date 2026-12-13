// 星陽マップのデータ(rail.json / train.json)から、AIチャット用の小さな経路データ chat-graph.json を作ります。
//   使い方: node tools/build-chat-graph.mjs            (GitHub から取得)
//           MAP_DIR=../seiyo_map node tools/build-chat-graph.mjs   (手元のフォルダから)
// Node 18 以上。外部パッケージは不要です。
import { readFile, writeFile } from 'node:fs/promises';

const RAW = 'https://raw.githubusercontent.com/seiyo-project/seiyo_map/main/';
const load = async name => process.env.MAP_DIR
  ? JSON.parse(await readFile(`${process.env.MAP_DIR}/${name}`, 'utf8'))
  : await (await fetch(RAW + name)).json();

const parse = s => {                       // "[NN23][ML01]長海|Nagaumi" → { codes, name }
  const m = /^((?:\[[^\]]+\])*)(.*?)(?:\|.*)?$/.exec(String(s));
  return { codes: [...m[1].matchAll(/\[([^\]]+)\]/g)].map(x => x[1]), name: m[2].trim() };
};
const prefix = c => c.replace(/\d+$/, '');

const rail = await load('rail.json');
const train = (await load('train.json'))[0];

const names = [], codeSet = [], idx = new Map();
const node = (name, codes) => {
  if (!idx.has(name)) { idx.set(name, names.length); names.push(name); codeSet.push(new Set()); }
  const i = idx.get(name); codes.forEach(c => codeSet[i].add(c)); return i;
};

const edges = new Map();
for (const s of rail.sections) {
  if (s.mode && s.mode !== 'train') continue;
  const f = parse(s.from), t = parse(s.to);
  const a = node(f.name, f.codes), b = node(t.name, t.codes);
  if (a === b) continue;
  const pf = new Set(f.codes.map(prefix)), common = t.codes.map(prefix).filter(p => pf.has(p));
  const line = [...new Set(common)].sort().join('/');
  const dist = Math.round(s.distanceM);
  const sec = Math.round(s.runtime?.travelSec ?? s.runtime?.observedSec ?? dist / 20);
  const key = [Math.min(a, b), Math.max(a, b), line].join('|');
  const old = edges.get(key);
  if (!old || dist < old[2]) edges.set(key, [Math.min(a, b), Math.max(a, b), dist, sec, line]);
}

const svSeen = new Set(), sv = [];
const sidName = Object.fromEntries(Object.entries(train.stations).map(([id, v]) => [id, parse(v.name).name]));
for (const r of train.routes) {
  const ids = r.stations.map(x => String(x).split('_')[0]);
  const list = ids.map(id => idx.get(sidName[id])).filter(i => i != null);
  if (list.length < 2) continue;
  const line = r.name.split('|')[0], type = (r.number || '').split('|')[0];
  const key = line + '|' + type + '|' + list.join(',');
  if (svSeen.has(key)) continue; svSeen.add(key);
  sv.push([line, type, list]);
}

const out = { rev: rail.rev ?? 0, st: names.map((n, i) => [n, [...codeSet[i]].join(',')]), ed: [...edges.values()], sv };
const json = JSON.stringify(out);
await writeFile(new URL('../chat-graph.json', import.meta.url), json);
console.log(`駅 ${names.length} / 区間 ${out.ed.length} / 系統 ${sv.length} / ${(json.length / 1024).toFixed(1)} KB`);
