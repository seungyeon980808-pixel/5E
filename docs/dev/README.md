# 5E 개발 기록

5E를 만드는 사람(사람·AI 모두)을 위한 기록입니다. **지금 맞는 설명과 왜 그렇게 정했는지**만 둡니다. 날짜별 작업 일지·커밋 표·세션 지시문은 남기지 않습니다(그건 git 기록으로 충분).

## 처음 읽을 것

| 문서 | 내용 |
|---|---|
| [overview.md](overview.md) | 세 프로그램(5E_image·5E_exam·5E_hwp)의 역할과 큰 구조, 저장소 폴더 지도 |
| [decisions.md](decisions.md) | 확정된 결정 (날짜·결정·이유 한 줄) |
| [roadmap.md](roadmap.md) | 1.7.1 / 1.7.2 / 1.8.0 / 1.9.0 / 2.0.0 범위와 뒤로 미룬 것, 구조 부채 |
| 루트 `DESIGN.md` | 화면·디자인 규칙 |
| [design-checklist.md](design-checklist.md) | 시안·구현 전에 볼 것: 일하는 순서, 테마별 색, AI 작업대 배치, 찍을 상태, 자동 검사 |
| 루트 `AGENTS.md` | AI 작업자(Codex·Claude) 규칙 |

## 주제별

| 폴더 | 내용 |
|---|---|
| [data-model/](data-model/) | 객체 구조(`object-schema.md`), 이미지→객체 경계(`image-object-seam.md`), 기출 라이브러리 자료 계약(`exam-library-spec.md`), `.5e` 파일 형식(`file-format.md`) |
| [exam/](exam/) | 5E_exam(옛 ExamPool): 출제 흐름, 새 문항 창, 보관함·카드, 기출 복원 엔진, 배치 안정성, 클립보드 |
| [typeset/](typeset/) | 조판 기준(수능 실측값 포함), 학교 양식 자동 조판 |
| [hwp/](hwp/) | 5E_hwp: 기능 목록, 기호 팔레트, rhwp 작업실·확인 기록, Safari 한글 입력 |
| [image/](image/) | 5E_image: 라벨 작업, 박스 부분 수정, 수동 나누기, 삽화 외형, 엔진 v2 경계 |
| [graph/](graph/) | 그래프 복원 계약·수용 기준·작업대·엔진 범위 계획 |
| [desktop/](desktop/) | 설치판 개발 실행(맥·윈도우), 릴리즈 올리는 법 |
| [operations/](operations/) | 문제 신고·방문자 집계 운영 |
| [quality/](quality/) | 검사 순서·전체 회귀·알려진 실패 운영 |
| [research/](research/) | 2.0 교육과정 자료 설계, 문항 검토 조사 |
| [feature-handoff-1.7.0.md](feature-handoff-1.7.0.md) | 1.7.0 기능 인계(큰 문서). 영역별 문서로 나눠 녹이는 중 |

## 문서 쓰는 규칙

1. **공개 저장소입니다.** 다음은 쓰지 않습니다 — 개인 컴퓨터의 절대 경로(`/Users/…`, `C:\Users\…`), 이메일 주소, 클라우드 드라이브 폴더 경로·문서 ID, 키·토큰 값과 그 파일 위치, 작업용 임시 주소, 실제 학교 이름, 학생 정보, 고치지 않은 보안 취약점의 재현 절차. 경로는 저장소 기준 상대 경로로, 개인 자료는 「원본 자료 폴더」처럼 일반화합니다. `desktop/public-docs-privacy.test.cjs`(단위 검사에 포함)가 문서뿐 아니라 저장소 추적 파일 전체(코드·검사·도구, 바이너리·node_modules·vendor 제외)를 검사합니다.
2. **날짜 기록 대신 고쳐 씁니다.** 결정이 바뀌면 새 문서를 더하지 말고 그 문서를 고치고, `decisions.md`에 한 줄 남깁니다.
3. 사용자에게 보이는 글과 커밋 메시지는 한국어로 씁니다.
4. 코드가 문서와 다르면 코드가 맞습니다. 문서를 고칩니다.
5. 문서를 옮기면 그 경로를 적은 곳(`git grep 파일이름`)을 같이 고칩니다.
