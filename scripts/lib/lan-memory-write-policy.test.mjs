/**
 * 「局域网共享记忆 · 家人可写」判据核心的**自测**（正控 ＋ 负控 ＋ 变异）。
 *
 * ⚠️ **不许恒绿** —— 每条判据都要能被变异打红（既有纪律 2026-12-14 15:2x）。
 *
 * 跑法：`node scripts/lib/lan-memory-write-policy.test.mjs`
 */

import {
  MEMORY_DENIALS, MEMORY_MODES, MEMORY_MODE_READ, MEMORY_MODE_WRITE,
  ACTION_MEMORY_WRITE, ACTION_MEMORY_READ, AUDIT_ACTIONS_V2,
  LAN_WRITE_METADATA_KEY, WRITE_SEMANTIC_APPEND_ONLY,
  authorizeZoneMode, authorizeMemoryTier, migrateLegacyMemoryGrant,
  buildMemoryAuditRow, auditRowCarriesCredential, normalizeAuditScope, filterAuditRows,
  resolveZoneWrite, sharedWriteUri, buildWriteMetadata,
} from './lan-memory-write-policy.mjs';

let pass = 0;
let fail = 0;

/** @param {string} name @param {boolean} ok @param {string} [extra] */
function t(name, ok, extra) {
  if (ok) { pass++; console.log('  ✔ ' + name); }
  else { fail++; console.log('  ✘ ' + name + (extra ? ' ⇒ ' + extra : '')); }
}

console.log('══ ① 写路径授权 ══');

// 正控：区授了 read+write ⇒ 写放行。
const g1 = { zones: [{ zone: 'family', modes: ['read', 'write'] }] };
t('授了 write ⇒ 放行', authorizeZoneMode(g1, 'family', 'write').ok === true);
t('授了 read ⇒ 读放行', authorizeZoneMode(g1, 'family', 'read').ok === true);

// 负控 1：这一块区没授 ⇒ zoneNotGranted ＋ 403。
const r1 = authorizeZoneMode({ zones: [{ zone: 'other', modes: ['read', 'write'] }] }, 'family', 'write');
t('别的区授了写不放过这一块', r1.ok === false && r1.reason === MEMORY_DENIALS.zoneNotGranted, JSON.stringify(r1));
t('区没授 ⇒ 403', r1.status === 403);

// 负控 2：只授了 read，却来写 ⇒ modeNotAllowed（**不是** zoneNotGranted）。
const r2 = authorizeZoneMode({ zones: [{ zone: 'family', modes: ['read'] }] }, 'family', 'write');
t('只授读却来写 ⇒ modeNotAllowed', r2.ok === false && r2.reason === MEMORY_DENIALS.modeNotAllowed, JSON.stringify(r2));
t('模式不足 ⇒ 403', r2.status === 403);

// 负控 3：区不存在 ⇒ zoneUnknown ＋ 404（**不是** 403）。
const r3 = authorizeZoneMode(g1, 'ghost', 'write', { zoneExists: (z) => z === 'family' });
t('区不存在 ⇒ zoneUnknown', r3.ok === false && r3.reason === MEMORY_DENIALS.zoneUnknown, JSON.stringify(r3));
t('区不存在 ⇒ 404（不是权限问题）', r3.status === 404);

// ⚠️ **逐区粒度**（不许「任一区有 write 就放行」）。
const g2 = { zones: [{ zone: 'a', modes: ['read'] }, { zone: 'b', modes: ['read', 'write'] }] };
t('A 区只读 ⇒ A 区写不进去', authorizeZoneMode(g2, 'a', 'write').reason === MEMORY_DENIALS.modeNotAllowed);
t('B 区可写 ⇒ B 区写得进', authorizeZoneMode(g2, 'b', 'write').ok === true);

// 能力闸：记忆档压根没授 ⇒ capabilityNotGranted。
t('记忆档空 ⇒ capabilityNotGranted', authorizeMemoryTier({ memory: { zones: [] } }).reason === MEMORY_DENIALS.capabilityNotGranted);
t('记忆档有区 ⇒ 能力闸过', authorizeMemoryTier({ memory: g1 }).ok === true);

// 迁移：旧形状 ⇒ 新形状（一次性迁移，不是兼容读取）。
const migrated = migrateLegacyMemoryGrant({ zones: ['family'], modes: ['read', 'write'] });
t('旧形状迁移成逐区带模式', migrated.zones.length === 1 && migrated.zones[0].zone === 'family' && migrated.zones[0].modes.includes('write'));
const migratedReadOnly = migrateLegacyMemoryGrant({ zones: ['family'] });
t('旧形状无 modes ⇒ 缺省 read', migratedReadOnly.zones[0].modes.length === 1 && migratedReadOnly.zones[0].modes[0] === 'read');
const migratedNew = migrateLegacyMemoryGrant(g1);
t('新形状迁移后不变', migratedNew.zones[0].zone === 'family' && migratedNew.zones[0].modes.length === 2);
t('迁移结果只含新形状（无平铺 modes）', !Object.prototype.hasOwnProperty.call(migratedNew, 'modes'));

console.log('══ ② 审计 ══');

const row = buildMemoryAuditRow({
  at: '2026-12-28T00:00:00Z', actor: 'device-b', action: ACTION_MEMORY_WRITE,
  result: 'allowed', network: { kind: 'wifi', ssid: 'Home', cidr: '192.168.1.0/24', ssid_present: true },
  pair_id: 'p-1', request_id: 'r-1', zone: 'family', target: 'lan://family/device-b/abc',
});
t('审计行有 zone', row.zone === 'family');
t('审计行有 target', row.target === 'lan://family/device-b/abc');
t('审计行 action 是 memory_write', row.action === ACTION_MEMORY_WRITE);
t('审计行有十格 ＋ 两格新格', ['at','actor','action','capability','result','reason','network','pair_id','request_id','model','zone','target'].every((k) => k in row));

// 审计里不许出现凭据。
const dirty = buildMemoryAuditRow({
  at: 'x', actor: 'a', action: ACTION_MEMORY_WRITE, result: 'allowed',
  network: {}, zone: 'family', target: 't',
});
dirty.reason = 'leak pair_secret=abc';
t('审计行夹带凭据能被检出', auditRowCarriesCredential(dirty) === true);
t('干净审计行不误报', auditRowCarriesCredential(row) === false);

// 可见域：对端默认只看自己。
const rows = [
  { actor: 'device-b', action: ACTION_MEMORY_WRITE },
  { actor: 'device-c', action: ACTION_MEMORY_WRITE },
];
t('scope 缺省是 self', normalizeAuditScope(undefined) === 'self');
t('scope=self 只留自己的行', filterAuditRows(rows, 'self', 'device-b').length === 1);
t('scope=all 全留', filterAuditRows(rows, 'all', 'device-b').length === 2);
t('动作闭集含 memory_write/memory_read', AUDIT_ACTIONS_V2.includes(ACTION_MEMORY_WRITE) && AUDIT_ACTIONS_V2.includes(ACTION_MEMORY_READ));

console.log('══ ③ 冲突处理 ══');

const c1 = resolveZoneWrite({ mode: 'write', sameUriRows: 0 });
t('首次写 ⇒ 一行', c1.rows === 1 && c1.merged === false && c1.superseded === false);
const c2 = resolveZoneWrite({ mode: 'write', sameUriRows: 1 });
t('同一 uri 再写 ⇒ 两行都在（不合并、不覆盖）', c2.rows === 2 && c2.merged === false);
t('语义是只追加', WRITE_SEMANTIC_APPEND_ONLY === 'append_only');
const c3 = resolveZoneWrite({ mode: 'write', ownerInvalidation: true, sameUriRows: 3 });
t('主人失效 ⇒ 软删（不是覆盖）', c3.superseded === true && c3.rows === 0);

const uri = sharedWriteUri('family', 'device-b', 'hash123');
t('uri 前缀含 writer', uri === 'lan://family/device-b/hash123');
t('两个 writer ⇒ 两个 uri（天然不撞）', sharedWriteUri('family', 'device-b', 'h') !== sharedWriteUri('family', 'device-c', 'h'));

const meta = buildWriteMetadata({
  actor_device_id: 'device-b', actor_principal: 'alice', pair_id: 'p-1',
  written_at: '2026-12-28T00:00:00Z', request_id: 'r-1',
});
t('落笔的人在 metadata 的既有列里', !!meta[LAN_WRITE_METADATA_KEY] && meta[LAN_WRITE_METADATA_KEY].actor_device_id === 'device-b');
t('metadata 只带那一格（不塞别的）', Object.keys(meta).length === 1);

console.log('══ ④ 变异（每条判据都要能被打红）══');
// M1：把「逐区判」改成「任一区有 write 就放行」⇒ ⇒ 负控必须变红。
const buggy = { zones: [{ zone: 'a', modes: ['read'] }, { zone: 'b', modes: ['read', 'write'] }] };
const buggyAny = { zones: buggy.zones };
const anyWrite = (g, zone) => buggyAny.zones.some((z) => z.modes.includes('write'));
t('变异：任一区有 write ⇒ A 区被误放行', anyWrite(buggy, 'a') === true);
t('正确实现不会误放行 A 区', authorizeZoneMode(buggy, 'a', 'write').ok === false);

// M2：把 modeNotAllowed 并进 zoneNotGranted ⇒ ⇒ 原因码就不再两分。
t('变异：合并原因码后 modeNotAllowed 消失', MEMORY_DENIALS.modeNotAllowed === MEMORY_DENIALS.zoneNotGranted ? false : true);
t('两枚原因码确实不同', MEMORY_DENIALS.zoneNotGranted !== MEMORY_DENIALS.modeNotAllowed);
t('区不存在与区没授是两枚码', MEMORY_DENIALS.zoneUnknown !== MEMORY_DENIALS.zoneNotGranted);

// M3：审计里塞凭据必须被抓。
const leak = { ...row, reason: 'x-shadow-pair-sig=leak' };
t('变异：签名串进审计被抓', auditRowCarriesCredential(leak) === true);

// M4：scope 缺省若变成 all ⇒ ⇒ 对端能看全量。
const oldNormalize = (s) => (s === 'self' ? 'self' : 'all');
t('变异：缺省 all 会漏全量', oldNormalize(undefined) === 'all' && filterAuditRows(rows, 'self', 'device-b').length === 1);
t('正确实现缺省 self', normalizeAuditScope(undefined) === 'self');

console.log('──');
console.log('通过 ' + pass + ' ／ 失败 ' + fail + '（' + pass + '/' + (pass + fail) + '）');
process.exit(fail === 0 ? 0 : 1);