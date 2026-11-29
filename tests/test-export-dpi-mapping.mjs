// 11-29 시안 4: 내보내기 해상도는 300·600, 처음 값 600. 예전에 고른 200·400은 가까운 쪽으로.
import assert from 'node:assert/strict';
import { EXPORT_DPIS, DEFAULT_EXPORT_DPI, nearestExportDpi, loadExportDpi, saveExportDpi } from '../js/export-dpi.js';

assert.deepEqual(EXPORT_DPIS, [300, 600]);
assert.equal(DEFAULT_EXPORT_DPI, 600);
assert.equal(nearestExportDpi(200), 300);
assert.equal(nearestExportDpi(300), 300);
assert.equal(nearestExportDpi(400), 300);
assert.equal(nearestExportDpi(450), 600);// 거리가 같으면 큰 쪽
assert.equal(nearestExportDpi(600), 600);
assert.equal(nearestExportDpi(1200), 600);
assert.equal(nearestExportDpi('abc'), 600);
assert.equal(nearestExportDpi(0), 600);

const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }; };
const s = store();
assert.equal(loadExportDpi(s), 600);// 저장한 적 없음
s.setItem('5e.export.dpi', '200'); assert.equal(loadExportDpi(s), 300);
s.setItem('5e.export.dpi', '400'); assert.equal(loadExportDpi(s), 300);
saveExportDpi(600, s); assert.equal(loadExportDpi(s), 600);
saveExportDpi(250, s); assert.equal(s.getItem('5e.export.dpi'), '300');
assert.equal(loadExportDpi({ getItem() { throw new Error('막힘'); } }), 600);
console.log('test-export-dpi-mapping: ok');
