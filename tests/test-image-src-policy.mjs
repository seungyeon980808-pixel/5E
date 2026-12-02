import test from 'node:test';
import assert from 'node:assert/strict';
import { isLoadableImageSrc, loadableImageSrc, blankOutsideImageSources } from '../js/image-src-policy.js';

// F198·F205: 프로젝트 파일·붙여 넣은 객체의 그림 주소는 data:, blob:, 앱과 같은 출처 안 경로만 불러온다.
const WEB = 'https://app.example/index.html?mode=pro';
const DESKTOP = 'file:///Applications/Example.app/Contents/Resources/app/index.html';
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

test('앱이 만드는 그림 주소(data:, blob:)와 빈 주소는 그대로 둔다', () => {
  for (const base of [WEB, DESKTOP, '']) {
    for (const src of [PNG, 'DATA:image/svg+xml;charset=utf-8,%3Csvg/%3E', 'blob:https://app.example/0b1c', '']) {
      assert.equal(isLoadableImageSrc(src, base), true, `${src.slice(0, 24)} @ ${base}`);
      assert.equal(loadableImageSrc(src, base), src);
    }
  }
});

test('웹판: 같은 출처 안 경로만 불러온다', () => {
  for (const src of ['assets/a.png', './a.png', '/assets/a.png', '../a.png', 'https://app.example/assets/a.png']) {
    assert.equal(isLoadableImageSrc(src, WEB), true, src);
  }
  for (const src of [
    'http://tracker.example/a.png', 'https://tracker.example/a.png', 'http://app.example/a.png',
    '//tracker.example/a.png', '\\\\tracker.example\\a.png', ' https://tracker.example/a.png',
    'ht\ntps://tracker.example/a.png', '\thttps://tracker.example/a.png', 'HTTPS://tracker.example/a.png',
    'https://app.example@tracker.example/a.png', 'https://app.example:8443/a.png', 'http://192.168.0.1/admin',
    'http://127.0.0.1:8080/a.png', 'file:///etc/hosts', 'ftp://tracker.example/a.png', 'javascript:alert(1)',
  ]) {
    assert.equal(isLoadableImageSrc(src, WEB), false, JSON.stringify(src));
    assert.equal(loadableImageSrc(src, WEB), '');
  }
});

test('설치판(file:): 앱 폴더 안 경로만 불러온다', () => {
  for (const src of ['assets/a.png', './assets/a.png']) assert.equal(isLoadableImageSrc(src, DESKTOP), true, src);
  for (const src of [
    'https://tracker.example/a.png', '//tracker.example/a.png', 'file:///etc/hosts', '/etc/hosts',
    '../../../../../../etc/hosts', 'file://server/share/a.png',
    'file:///Applications/Example.app/Contents/Resources/app/../../../../../etc/hosts',
  ]) {
    assert.equal(isLoadableImageSrc(src, DESKTOP), false, src);
  }
});

test('글자가 아닌 주소와 기준 주소를 모를 때의 경로는 불러오지 않는다', () => {
  for (const src of [null, undefined, 7, ['https://tracker.example/a.png'], { toString: () => 'https://tracker.example/a.png' }]) {
    assert.equal(isLoadableImageSrc(src, WEB), false);
    assert.equal(loadableImageSrc(src, WEB), '');
  }
  assert.equal(isLoadableImageSrc('assets/a.png', ''), false);
  assert.equal(isLoadableImageSrc('assets/a.png', 'not a url'), false);
});

test('들어온 객체 목록: 바깥 그림 주소만 비우고 객체는 남긴다', () => {
  const objects = [
    { id: 'a', type: 'image', src: 'https://tracker.example/a.png', x: 1 },
    { id: 'b', type: 'svgAsset', assetId: 'pulley', src: ['https://tracker.example/b.png'] },
    { id: 'c', type: 'image', src: PNG },
    { id: 'd', type: 'svgAsset', assetId: 'pulley' },
    { id: 'e', type: 'image', src: 'assets/e.png' },
    { id: 'f', type: 'text', text: 'https://tracker.example/', src: 'https://tracker.example/f.png' },
    null,
  ];
  assert.equal(blankOutsideImageSources(objects, WEB), 2);
  assert.deepEqual(objects, [
    // 1.7.3 시안 30 2절: 비운 객체에는 blockedSrc 표시(편집 화면 빗금 칸)를 남긴다.
    { id: 'a', type: 'image', src: '', x: 1, blockedSrc: true },
    { id: 'b', type: 'svgAsset', assetId: 'pulley', src: '', blockedSrc: true },
    { id: 'c', type: 'image', src: PNG },
    { id: 'd', type: 'svgAsset', assetId: 'pulley' },
    { id: 'e', type: 'image', src: 'assets/e.png' },
    { id: 'f', type: 'text', text: 'https://tracker.example/', src: 'https://tracker.example/f.png' },
    null,
  ]);
  assert.equal(blankOutsideImageSources(null, WEB), 0);
});
