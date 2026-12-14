import {isWrapped} from './model.js';
// 구성 이름이 한글 문서에 글로 찍히는지: 상자 묶음의 제목, 과정 제목, (가)·(나) 같은 그림 이름. handoff.js 조판과 같은 조건.
// 12-14: live-patch.js가 이 판정 하나 때문에 handoff.js를 가져와 정적 순환이 생겼다. 조판(handoff)과 바로 넣기(live-patch)가 같이 쓰는 잎 모듈.
export const labelInDocument=b=>!!b.label&&(b.kind==='steps'||b.heading===true||b.kind==='group'&&(b.boxed===true||b.boxed===undefined&&b.label==='실험')||b.kind==='figure'&&!!b.figure&&!isWrapped(b)&&/^\(.+\)$/.test(b.label));
