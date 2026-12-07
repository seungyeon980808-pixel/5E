# 기출 탐색기 변환기(복사본)

출처: github.com/seungyeon980808-pixel/exam-search @ f70deeeec7477d3f38d68c9a626ce6cb15806c31 (같은 저자, AGPL-3.0).
PDF 글자·수식 위치로 문항 구조(stem/ask/bogi/choice)와 그림 영역을 읽는다. AI를 쓰지 않는다.
ExamPool 쪽 변경은 `pdf-viewer.mjs`의 `setPdfSource`(공개 게이트웨이 대신 PDF 바이트를 넘겨받기) 하나뿐이다.

12-07: `live-convert.mjs`의 `attachTextCharges`가 글자 뒤에 올려 쓴 별표(A*)도 같은 줄로 붙인다(별표만 한 줄로 떨어지던 것).

12-07: `ruled-text-fractions.mjs`가 숫자·영문만 있는 짧은 가로선 분수(1/4, G/A)도 분수로 묶는다. 선 끝에 걸친 조각은 글자 수 비율로 나누고, 분자·분모 아래위 작은 글자는 아래·위 첨자로 쓴다. 받은 배열은 고치지 않는다.
