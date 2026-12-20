# 자료실 검색용 원본과 색인

기존 과학 문항 묶음은 그대로 읽는다. 기출 탐색기에서 가져오는 PDF와 보조 색인은 별도 Workers 정적 파일로 제공한다. 생성물과 원본은 저장소에 넣지 않는다.

| Worker | 공개 디렉터리 | 자료 |
|---|---|---|
| 5e-library-regions | regions | 공통 지문, 여러 단 문항, 그림·표 후보와 PDF별 단어 좌표 |
| 5e-library-reference | site | kice, imyong 시험지와 색인, previews/imyong 미리보기 |
| 5e-library-supplements | extra | science, answers, corrections.json |
| 5e-library-thumbs | thumb | q 아래에 비과학 문항 ID와 PDF 해시로 찾는 WebP |
| 5e-library-cards | cards | cards 아래에 과학 기출 문항 ID로 찾는 WebP |

## 재생성

저장소 루트에서 실행한다. Python 3.12와 PyMuPDF를 사용한다. E는 기출 탐색기 Git 저장소, CACHE는 원본 PDF 캐시, DRIVE는 공유 자료 폴더, FRAME은 기존 기출 탐색기 프레임 사본, T는 작업용 빈 디렉터리다. 모두 절대 경로를 쓴다.

```sh
python3 data/library-reference/build.py "$E" "$CACHE" "$DRIVE" "$T/site"
python3 data/library-reference/thumbnails.py "$FRAME" "$T/site" "$T/thumb/q"
python3 data/library-reference/answers.py "$E" "$T"
python3 data/library-reference/supplements.py "$DRIVE" "$T/extra/science"
python3 data/library-reference/reconcile.py "$DRIVE" "$T/extra"
python3 data/library-reference/reading.py "$E" "$T/site" "$T/regions"
python3 data/library-reference/regions.py "$T"
python3 data/library-reference/reading_figures.py "$T"
```

- 기출 탐색기 기준 커밋은 build.py의 ref에 있다. 해당 커밋에서 previews/imyong과 cards 폴더를 각각 site와 cards로 내보낸다. 2027학년도 9월·수능 카드 320장은 기존 11월 추가 자료에서 보충한다.
- PDF와 WebP는 링크로 준비한다. 배포할 때 각 공개 디렉터리에 정적 파일 읽기를 허용하는 Access-Control-Allow-Origin 헤더를 적용하고 해당 디렉터리만 배포한다. 작업용 디렉터리 전체를 올리지 않는다.
- 재생성한 압축 파일과 보완 파일의 SHA-256을 js/pdf-library/reference-pack.js와 대조한다. 정답·해설은 PDF 원본 조회용이며 자동 채점용으로 확정하지 않는다.
- 원본 PDF의 해시가 다르면 기존 문항 위치 보완을 적용하지 않는다. 원문에 텍스트가 없는 스캔은 제목과 메타데이터로 조회한다.


## 원문 영역과 검색

- `reading.json.gz`는 기존 지문과 문항의 위치를 페이지 번호와 너비·높이 기준 비율로 저장한다. 원문 순서를 보존하며 같은 지문에 묶인 문항은 개별 식별자를 유지한다.
- `figures.json.gz`는 문항 내부, `continuation.json.gz`는 공통 지문 및 이어지는 영역의 후보를 담는다. 그림과 표는 PDF의 이미지·선분을 이용해 추정한다. 오인식 또는 누락된 영역은 원문에서 직접 자른다.
- 세 색인의 SHA-256은 `js/pdf-library/reading-pack.js`에서 검증한다. 단어 좌표는 원본 PDF의 SHA-256으로 필요한 파일만 읽는다. 강조 레이어는 복사 이미지에 포함하지 않는다.
- 통계는 `stats.json.gz`에 기록한다. 입력 PDF의 처리 오류가 없는지, 재생성한 색인의 해시가 맞는지 확인하고 정적 자료만 올린다. 실험용 OCR은 호출하지 않는다.
