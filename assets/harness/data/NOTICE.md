# 실려 있는 자료의 출처

## curriculum-2022.json — 2022 개정 교육과정 성취기준 원문(중학교·고등학교)

- 성취기준 원문: 교육부 고시 제2022-33호 별책3·4·20·21, 국가교육위원회 고시 제2024-3호 별책22.
  고시 원문은 저작권법 제7조 제2호에 따라 보호받지 않는 저작물이며, 정확성과 추적을 위해 출처를 적는다.
- 정리 자료(코드·과목·영역 묶음): korean-secondary-learning-map-mcp 0.3.0
  (https://github.com/raphysicst-create/korean-secondary-learning-map-mcp) 의 `data/kr`에서 `scripts/build-harness-curriculum.mjs`로 만들었다. MIT 라이선스.
- 들어 있지 않은 것: 초등학교, 특성화고 전문교과, 2015 개정, 국가교육위원회 고시 제2026-1호(2026.1.21.) 개정분.

### 정리 자료의 라이선스 원문 (MIT)

```
MIT License

Copyright (c) 2026 raphysicst-create

This repository — including its build scripts, validators, dataset,
ontology artifacts, and documentation — is an original work by the
copyright holder, compiled from publicly available information about
the national secondary curriculum of the Republic of Korea. It was
inspired by, but does not copy content or data from, the Marble Skill
Taxonomy. No rights to the official curriculum source documents
themselves are granted or implied — see NOTICE.md.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## curriculum-2015.json · curriculum-notes-2022.json — 과학과 성취기준 원문·해설·범위(11-29)

- 2015 개정: 교육부 고시 제2015-74호 [별책 9] 과학과 교육과정. 2022 개정 해설·고려 사항: 교육부 고시 제2022-33호 [별책 9] 과학과 교육과정.
  고시문 글을 그대로 옮겼다(저작권법 제7조 제2호, 보호받지 않는 저작물). `scripts/build-harness-kice.py`가 근거 DB 폴더에서 만든다.
- 범위(limits)는 해설·고려 사항·유의 사항 가운데 「다루지 않는다·~만 다룬다·정성적」 같은 범위 제한 문장을 뽑은 것(원문 그대로).

## kice/ — 평가원 기출 분석 카드·평가원 문장(11-29)

- cards-<과목>.json: 2018~2027학년도 평가원 모평·수능 과학탐구 8과목 문항을 AI(Codex gpt-6.1-sol)가 공식 정답과 맞춰 분석한 결과(성취기준·개념·출제 틀·함정·〈보기〉 명제 참거짓·수법). 분석은 참고용이며 틀릴 수 있다.
- phrases.json: 평가원 2007~2027학년도 발문·조건·〈보기〉·선지 문장(미리 변환한 문항에서 뽑음)과 학평 같은 꼴 횟수.
- 원문 문항은 싣지 않는다. 화면에서 누르면 5e-exam-pdf 정적 주소(/q/<id>.json)에서 받는다.

### 과학과 교육과정 원문
- 2015-science.pdf — 교육부 고시 제2015-74호 별책 9, 278쪽
- 2022-science.pdf — 교육부 고시 제2022-33호 별책 9, 292쪽
- science-pages.json — 두 고시 PDF의 쪽별 성취기준 코드 색인. PDF 텍스트를 NFKC로 정규화하고 공백을 제거하여 대괄호 안의 코드를 1부터 시작하는 PDF 쪽 번호에 연결했다. 원문 화면에서 해당 쪽의 코드를 다시 확인한다.
