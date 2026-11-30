/* ===== 창 닫기 확인 (1.7.3 정한 것 4) =====
 * 저장하지 않은 편집이 있을 때 창을 닫으면, 맥 기본 창 대신 앱 안의 확인 창(1.7.3 확인 창 모양)으로 묻는다.
 * 설치판 주 프로그램(desktop/main.cjs)이 창의 close를 잠시 막고 window.fiveEAskClose()를 부른다.
 * 정해진 시간 안에 답이 없으면(화면이 멈춤) 그때만 맥 기본 창으로 묻는다.
 *
 * 저장 안 한 편집을 아는 곳은 unsaved-work.js의 registerUnsavedCheck(검사 함수)로 알린다.
 */
import { showConfirm } from './ui-dialogs.js?v=1.7.0-four-session-integration';
import { hasUnsavedWork } from './unsaved-work.js?v=1.7.0-four-session-integration';

let asking = null;

// 저장 안 하고 닫기는 되돌릴 수 없으므로 벽돌색, 가선택은 「계속 편집」(정한 것 5).
export function askClose() {
  if (!hasUnsavedWork()) return Promise.resolve('close');
  if (asking) return asking;
  asking = showConfirm('저장하지 않은 편집이 있습니다. 창을 닫으면 이 편집은 사라집니다.', {
    title: '저장하지 않고 닫을까요?',
    okText: '닫기', cancelText: '계속 편집',
    okValue: 'close', cancelValue: 'stay',
    tone: 'danger', icon: 'warn', preselect: 'stay',
    className: 'cd-close-guard',
  }).finally(() => { asking = null; });
  return asking;
}

if (typeof window !== 'undefined') { window.fiveEAskClose = askClose; window.fiveEHasUnsaved = hasUnsavedWork; }
