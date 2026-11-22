// 分数量纲（1.0.118）：全部得分 ×10。本文件之外的分数常量（礼物分、报名 / 点赞 / 666、首礼、关注、灯牌、底分、火候门槛、
// 大哥 / 奖章 / 城市大哥门槛）都直接写成 ×10 之后的值；SCALE 是这套量纲的编号，存档、全网总榜的上报和下发都带着它，
// 新旧版本按它换算，谁先升级都不会把两种量纲的分记到一起：
//   · 存档 data/foodpk.json 顶层 scale：没有 = 旧量纲，启动时整份 ×10（core.mjs，先另存备份）
//   · 开发者服务端启动回包 / 事件流 room 包、取榜回包里的 scale：服务端存的是哪种量纲（旧服务端没有这一项 = 1）
//   · 上报批次 batch.scale：这一批的分是哪种量纲（没有 = 1，服务端自动 ×10 入账）
// 下面是「一份数据里所有分数 ×k」的换算，纯函数、不改传进来的对象：存档迁移、云端数据库迁移、新旧两端互相换算都用这一份。
// 只动分数；胜场、连冠、赛季、名字头像原样。k = 0.1（新 → 旧）时四舍五入取整
export const SCALE = 10;

const pts = (k) => (x) => Math.round((Number(x) || 0) * k);
const mapObj = (o, fn) => (o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([key, x]) => [key, fn(x)])) : o);

// Boards 的存档（boards.mjs toJSON）；只带其中几项的（云端每个直播间自己的省份榜 {week, month}）也行
export function scaleBoards(b, k) {
  if (!b || typeof b !== 'object') return b;
  const m = pts(k);
  const player = (p) => ({ ...p, v: m(p.v), ...(p.g != null && { g: m(p.g) }) });
  const period = (p) => (p && typeof p === 'object' ? { ...p, ...(p.players && { players: mapObj(p.players, player) }), ...(p.provs && { provs: mapObj(p.provs, (x) => ({ ...x, v: m(x.v) })) }) } : p);
  const prev = (p) => (Array.isArray(p?.list) ? { ...p, list: p.list.map(player) } : p);
  const hall = (h) => (Array.isArray(h) ? h.map((e) => ({ ...e, top: (e.top || []).map((x) => ({ ...x, v: m(x.v) })) })) : h);
  const out = { ...b };
  for (const key of ['week', 'month']) if (key in b) out[key] = period(b[key]);
  for (const key of ['prevWeek', 'prevMonth']) if (key in b) out[key] = prev(b[key]);
  if (b.hall && typeof b.hall === 'object') out.hall = { ...b.hall, week: hall(b.hall.week), month: hall(b.hall.month) };
  return out;
}
// 城市积分里的一个人 {name, avatar, p: {省: 积分}, g: {省: 其中送礼的}}
export function scaleMedalPlayer(p, k) {
  if (!p || typeof p !== 'object') return p;
  const m = pts(k);
  return { ...p, p: mapObj(p.p || {}, m), g: mapObj(p.g || {}, m) };
}
// Medals 的存档（medals.mjs toJSON）
export const scaleMedals = (md, k) => (md && typeof md === 'object' ? { ...md, ...(md.players && { players: mapObj(md.players, (p) => scaleMedalPlayer(p, k)) }) } : md);
// 一条记账条目（rankops.mjs）
export function scaleOp(o, k) {
  if (!o || typeof o !== 'object') return o;
  const m = pts(k);
  if (o.t === 'c') return { ...o, v: m(o.v), paid: m(o.paid) };
  if (o.t === 's') return { ...o, board: (o.board || []).map((x) => ({ ...x, score: m(x.score) })) };
  if (o.t === 'm') return { ...o, gains: (o.gains || []).map((g) => ({ ...g, votes: m(g.votes), paid: m(g.paid) })) };
  return o;
}
// 一条对局记录（arena.history）
function scaleRound(h, k) {
  if (!h || typeof h !== 'object') return h;
  const m = pts(k), out = { ...h };
  for (const key of ['score', 'base', 'total']) if (key in h) out[key] = m(h[key]);
  if (Array.isArray(h.board)) out.board = h.board.map((x) => ({ ...x, score: m(x.score) }));
  if (h.mvp && typeof h.mvp === 'object') out.mvp = { ...h.mvp, votes: m(h.mvp.votes) };
  return out;
}
// 整份存档（core.mjs 的 foodpk.json）换到 SCALE 量纲：没有 scale 标记的当旧量纲（1）。已经是 SCALE 的原样返回，所以重复执行不会再乘
export function migrateSave(saved) {
  const from = Number(saved.scale) || 1;
  if (from === SCALE) return saved;
  const k = SCALE / from, out = { ...saved, scale: SCALE };
  if (saved.boards) out.boards = scaleBoards(saved.boards, k);
  if (saved.medals) out.medals = scaleMedals(saved.medals, k);
  if (Array.isArray(saved.history)) out.history = saved.history.map((h) => scaleRound(h, k));
  const rs = saved.rankSync;
  if (rs && typeof rs === 'object') {
    out.rankSync = {
      ...rs,
      ...(Array.isArray(rs.pending) && { pending: rs.pending.map((o) => scaleOp(o, k)) }),
      ...(Array.isArray(rs.batches) && { batches: rs.batches.map((b) => (Array.isArray(b?.ops) ? { ...b, scale: SCALE, ops: b.ops.map((o) => scaleOp(o, k)) } : b)) }),
    };
  }
  return out;
}
