const test = require('node:test');
const assert = require('node:assert/strict');
const transfer = async deps => (await import('../js/rhwp-document-transfer.js')).createDocumentTransfer(deps);
test('저장 중 겹친 한글 전달 거부, 요청 시점 바이트와 이름 유지', async () => {
  const gate = Promise.withResolvers(), events = [];
  const send = await transfer({open() {}, blocked: () => false, setBusy: b => events.push(b),
    save: () => gate.promise, load: (bytes, name) => events.push([...bytes], name)});
  const bytes = new Uint8Array([1, 2]);
  const first = send(bytes, 'A/B');
  bytes[0] = 9;
  await assert.rejects(send([3], 'B'));
  gate.resolve();
  await first;
  assert.deepEqual(events, [true, [1, 2], 'A B.hwpx', false]);
});
test('원본 저장 실패 시 교체 금지, 실패 후 재전달 가능', async () => {
  let saves = 0, loads = 0, busy = false;
  const send = await transfer({open() {}, blocked: () => busy, setBusy: b => busy = b,
    save() { if (++saves === 1) throw Error('저장 실패'); }, load() { loads++; }});
  await assert.rejects(send([1]), /저장 실패/);
  assert.equal(loads, 0);
  await send([2]);
  assert.equal(loads, 1);
  assert.equal(busy, false);
});
