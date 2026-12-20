import assert from 'node:assert/strict';
import {concentricRatio,radiusRatio,dimensionHint} from '../assets/harness/model/figure-geometry.js';

function diagram(inner,outer,dashed=false){
  const width=440,height=400,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const r=Math.hypot(x-204,y-188);
    if((Math.abs(r-inner)<1||Math.abs(r-outer)<1)&&(!dashed||x%8<6)
       ||(x>=204&&x<=410&&Math.abs(y-188)<2))data[(y*width+x)*4+3]=255;
  }
  return {width,height,data};
}
assert.equal(radiusRatio('동심원 두 개. 바깥 원 반지름이 안쪽 원의 4배'),4);
assert.equal(radiusRatio('동심원 두 개 반지름 비는 2:5'),2.5);
for(const text of ['동심원 질량 4배','동심원 세 개 반지름 비 1:3','속력 비 1:4','동심원 반지름 비 0:3','동심원 반지름 비 1:4 축척 무관'])assert.equal(dimensionHint(text),'');
assert.ok(dimensionHint('동심원 반지름 비 1:4').includes('25'));
assert.ok(Math.abs(concentricRatio(diagram(42,168))-4)<.1);
assert.ok(Math.abs(concentricRatio(diagram(65,169,true))-2.6)<.1);
assert.equal(concentricRatio(diagram(0,168)),null);
assert.equal(concentricRatio(diagram(0,0)),null);

import {arrowRatio,forceRatio} from '../assets/harness/model/figure-geometry.js';
assert.equal(forceRatio(String.raw`정사각형 물체 왼쪽 $4\,\mathrm{N}$, 오른쪽 $12\,\mathrm{N}$ 화살표 길이는 힘에 비례`),3);
assert.equal(forceRatio('직사각형 왼쪽 8 N 오른쪽 2 N 화살표 길이와 무관'),null);
assert.equal(forceRatio('수레 화살표 길이는 속력에 비례'),null);
const width=300,height=120,data=new Uint8ClampedArray(width*height*4);
for(let y=15;y<=105;y++)for(let x=20;x<=270;x++){
  if(x===60||x===150||y===60&&(x<=60||x>=150))data[(y*width+x)*4+3]=255;
}
assert.equal(arrowRatio({width,height,data}),3);
assert.equal(arrowRatio(diagram(42,168)),null);
assert.equal(radiusRatio('동심원 두 개를 반지름 비가 정확히 1:4가 되도록'),4);
