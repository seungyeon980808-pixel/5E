# 소개 페이지 원본 (www.5e.ai.kr/page)

`page/`는 이 폴더에서 만든 결과물입니다. 소개 페이지를 고칠 때는 여기를 고친 뒤 다시 만듭니다.

## 고치는 곳

| 고칠 것 | 파일 |
|---|---|
| 장면 제목·설명·단계·재생 순서 | `v8/scene-S*.json` (S1~S6, S8, S9) |
| 첫 화면·문구 화면·메뉴 단추 | `v8/focus.js` |
| architecture | `v8/arch.js` · `v8/arch.css` |
| history(세 갈래 선) | `v8/opts1120.js` |
| download · 웹과 설치판 사양표 · FAQ | `v8/download.js` · `v8/faq.js` |
| 메뉴 단추 · 만든 사람 창 · 맨 아래 모양 | `v8/focus.js` · `v8/nav-foot.css` (맨 아래 글은 `index-v8.html`) |
| 후기(reviews) | `v8/voices.js` · `v8/voices.css` · `img/edu/` · `../cloudflare/reviews/` |
| 메뉴 진행선 · 메뉴 한 줄 | `v8/navsync.js` |
| 모양 마무리 | `v8/polish1120.css` |
| 페이지 뼈대 · 머리 정보(썸네일) | `index-v8.html` |

그림은 `img/`(= `../page/img`)에 둡니다. 새 그림도 여기에 넣으면 됩니다.

## 만들기

```bash
python3 page-src/v8/build_page.py
```

`page/index.html`을 새로 쓰고, 페이지가 쓰는 그림만 `page/img/`에 둡니다. 시안 도구(문구 탭 · 시안 알약 · 번호표)는 빠집니다.

## 시안으로 보기(문구 탭 · 시안 알약 · 휴대폰 미리보기 포함)

```bash
python3 page-src/v8/build.py
```

`page-src/5e-landing-v8.html`이 생깁니다(저장소에는 올리지 않음). 시안 묶음에는 mockup 스킬의 `bundle.py`(`~/Projects/mockup`)가 필요합니다.
저장소 맨 위에서 `python3 -m http.server`로 띄운 뒤 `/page-src/5e-landing-v8.html`을 엽니다.

문구 코멘트 탭을 쓰려면 `python3 page-src/comment/serve.py`를 함께 띄웁니다(127.0.0.1:8967).

## 게시

`page/`는 `scripts/web-release.cjs`의 웹 묶음에 포함됩니다. 소개 페이지만 따로 올릴 때는 `page/`와 `fonts/pretendard/`의 글꼴·라이선스만 공개용 폴더에 복사합니다. 작업 폴더 전체, 시험 글, 데이터베이스, 비밀값은 올리지 않습니다.

## 후기 운영

공식 소개 페이지의 `v8/usage.js`는 정식 웹·프리뷰의 `5e.visitor.v1`을 공유합니다. 별도 후기 주소는 조회 전용입니다.
설치판 집계 서버와 설치판 안내가 정식으로 준비되면 `index-v8.html`의 head에 `name="5e-desktop-usage"`인 meta의 content로 설치판 집계 조회 주소를 지정하고 다시 만듭니다. 그전과 설치판 수치 조회 실패 시에는 웹 기준으로만 표시합니다.

- 첫 방문에는 최신 공개 글 50건을 가져옵니다. 예시 글은 없으며, 등록이 확인된 뒤에만 완료 안내가 나옵니다. 공개 전 작성한 시안 글은 전송하지 않습니다.
- `www.5e.ai.kr`과 `5e.ai.kr`은 후기 전용 Worker로 요청합니다. 별도 공개 주소와 로컬 검수 서버는 같은 출처의 `/api/reviews`를 사용합니다. 별도 공개 주소에서 웹 이용 수는 기존 통계의 조회만 하며 별도로 집계하지 않습니다.
- `cloudflare/reviews`의 `DB`는 후기 전용 D1입니다. 처음에는 `migrations/0001_reviews.sql`을 적용합니다. `REVIEW_ADMIN_TOKEN`은 32~192자 무작위 접속 키이고 `PUBLIC_CONTACT_EMAIL`은 화면에 표시할 메일입니다. 두 값은 배포 환경에만 설정합니다. 접속 키가 없으면 등록은 열리지 않습니다.
- `/page/?manage=reviews#voices`에서 관리자 접속 키로 로그인합니다. 키는 URL·브라우저 저장소에 남기지 않습니다. 지운 글은 즉시 숨겨지고 마지막 삭제는 되돌릴 수 있습니다. 24시간이 지난 비공개 글과 1분이 지난 도배 방지 기록은 시간별 정리 작업에서 지웁니다.
- 확인용 서버는 `node scripts/review-server.mjs`로 실행합니다. `REVIEW_DB`를 지정하지 않으면 메모리만 씁니다. 파일로 보관하려면 공개 경로 밖을 지정합니다. 로컬 관리자 검수가 필요하면 전용 임시 키를 환경 변수로 제공합니다.
- `node --test tests/test-page-reviews.mjs`와 `node tests/test-page-reviews-browser.cjs`는 운영 자료와 분리된 저장소를 사용합니다.
