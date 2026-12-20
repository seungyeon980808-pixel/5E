# 출제 작업실의 화면과 상태

진입점은 `assets/harness/app.js`다. 여기서 세션을 연결하고 화면과 이벤트 모듈을 창마다 한 번 만든다. 아래 경로는 `assets/harness/` 기준이다.

| 고치려는 기능 | 파일 | 유지할 조건 |
|---|---|---|
| 시험지 전환, 입력 복원 | `state/workspace.js` | 창이 선택한 문항과 실행 중인 요청의 원래 문항을 구별한다. 전환할 때 비교 대상을 해제한다. |
| 대화 실행, 대기열 | `conversation-run.js`, `model/turn-policy.js` | 저장·취소는 원래 시험지, 화면 갱신은 현재 시험지에 적용한다. |
| AI 답변, 근거, 실행 카드 | `view/chat.js` | 메시지가 그대로면 DOM을 유지한다. 흘러가는 글과 작업 카드는 소속 대화에만 표시한다. |
| 설계표, 판 비교, 검토, 시험지, 점검 | `view/exam.js`, `view/paper.js` | 렌더링 시점의 시험지와 편집기를 읽는다. 입력 중인 칸을 교체하지 않는다. |
| 코멘트 상태 이름과 색상 | `view/comment-status.js` | 대화와 검토 화면에서 같이 사용한다. |
| 세션 목록, 이름 변경, 보관 | `view/sidebar.js` | 목록의 제목 변경이 다른 창에서 편집한 내용을 덮지 않게 한다. |
| 입력 키, 문항 찾기 | `events/keyboard.js`, `events/mentions.js` | 한글 조합 중 전송을 막고 문항 이동은 selectThread를 거친다. |
| 붙여넣기, 끌어 놓기 | `events/attachments.js`, `events/clipboard.js` | 첨부는 전송 전까지 해당 입력칸에 귀속한다. 비동기 결과는 원래 대상이 남아 있을 때만 적용한다. |
| 수식·문항 직접 편집 | `events/editor.js` | 편집을 시작한 시험지에 저장하고 교사가 바꾼 칸은 잠근다. |
| 근거 팝업과 기출 원본 | `events/citations.js` | 원본과 확대 도구를 요청 시점에 불러온다. |

## 변경 후 확인

새 검사 파일은 `tests/suite-manifest.json`에도 등록한다. 저장소 루트에서 다음 검사를 실행한다.

```sh
node --test tests/test-harness-{workspace-state,chat-view,exam-view,turn-policy,edit-run}.mjs
npm run test:unit
```

브라우저 검사는 이 워크트리의 미리보기 서버를 가리키는 PREVIEW_URL과 검사 출력 경로 EVIDENCE_DIR을 지정한다. 대화 전환은 `tests/test-harness-isolation-browser.cjs`, 수동 출제는 `tests/test-harness-profiles-browser.cjs`, 작성과 저장은 `tests/test-harness-draft-browser.cjs`로 확인한다. 모의 응답 검사는 모델이 새로 생성한 문항의 과학적 정확성을 보장하지 않는다.

## AI 요청 중단과 다시 보내기

본창의 `js/harness-agent-start.js`가 대화별로 모델 선택을 관리한다. 선택 도중 중단하면 늦게 반환된 선택 결과를 버린다. 공급자에게 보낸 뒤에는 시작할 때 썼던 연결로 중단 요청을 보낸다. 화면의 `agent.js`는 이미 종료한 요청의 응답이 다음 요청의 리스너나 대화 식별자를 바꾸지 못하게 한다.

설치판 Codex 연결은 `desktop/harness-agent.cjs`에 있다. 연결이 끊긴 경우와 응답이 늦어진 경우를 나눠 검사한다. `desktop/harness-client-recovery.test.cjs`와 `desktop/harness-agent-recovery.test.cjs`는 실제 모델을 호출하지 않는다.

## 출제 요청과 전환

`agent-run.js`가 단계별 모델 순서와 수동 모드의 대화 식별자를 정한다. 전환 가능 오류는 `profiles.js`의 ranked에서 판정한다. 도구 실행이나 사용자 개입 이후에는 다른 모델로 자동 전환하지 않는다. 시도 기록에는 실패한 모델을 포함하고 사용 집계는 완료한 모델로 남긴다.
