import {STRUCTURE_LOCK_MESSAGE} from './rhwp-exam-layout-lock.js?v=1.7.0-four-session-integration';

// 문서 교체와 같은 문서 안의 수정을 함께 검사한다. 커서 이동은 수정이 아니다.
export function documentVersion(bridge){
  return {generation:bridge.generation,revision:bridge.revision};
}
export function sameDocumentVersion(bridge,version){
  return bridge.generation===version.generation&&bridge.revision===version.revision;
}
export function assertDocumentVersion(bridge,version){
  if(!sameDocumentVersion(bridge,version))
    throw Object.assign(Error('문서가 바뀌었습니다. 위치를 다시 선택한 뒤 실행해주세요.'),{code:'document-changed'});
}

// 엔진 명령 전달기를 거치지 않는 직접 삽입에도 현재 구조 잠금을 적용한다.
export function requireStructureEdit(bridge){
  if(bridge.tableLayoutLocked)throw Error(STRUCTURE_LOCK_MESSAGE);
}

// 한글 문단을 옮기는 세 경로가 같은 범위를 검증한다. 되돌리기와 문서 해제는 호출자가 맡는다.
export function importParagraphs(target,source,section,index,{
  sourceSection=0,start=0,end=source.getParagraphCount(sourceSection),dryRun=false,
  message='한글 문서 작업을 완료하지 못했습니다.',
}={}){
  const before=target.getParagraphCount(section),size=end-start;
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||size<=0||
     !Number.isInteger(index)||index<0||index>before)throw Error(message);
  const request={sourceSection,sourceStart:start,sourceEnd:end,targetSection:section,insertBefore:index,count:1};
  let reply;
  try{
    const raw=target.importParagraphBlock(source,JSON.stringify({request,dryRun}));
    reply=typeof raw==='string'?JSON.parse(raw):raw;
    if(reply?.error||reply?.ok===false)throw Error(reply.error||message);
  }catch(error){
    // 팔레트의 HWPX 대체 삽입은 문단이 아직 추가되지 않은 경우에만 허용한다.
    if(target.getParagraphCount(section)!==before)throw Error(message,{cause:error});
    throw error;
  }
  const result=reply?.operationResult?.result,range=result?.inserted;
  if(reply?.dryRun!==dryRun||result?.targetSection!==section||
     range?.start!==index||range.end!==index+size||
     target.getParagraphCount(section)!==before+(dryRun?0:size))throw Error(message);
  return range;
}

// 엔진은 예외 대신 실패 응답을 돌려줄 수도 있다. 성공을 확인한 뒤에만 복원된 문서를 사용한다.
export function restoreDocumentSnapshot(document,id){
  const raw=document.restoreSnapshot(id);
  const result=typeof raw==='string'?JSON.parse(raw):raw;
  if(result?.ok!==true||result.error)throw Error('이 문서의 취소 기록이 더 이상 유효하지 않습니다.');
}
