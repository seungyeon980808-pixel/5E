// 출제 대화 한 차례(agentSend)의 실행 규칙. 화면·저장소를 건드리지 않는 순서·판단만 둔다.
// 모델 한 칸 = 엔진 세션 한 칸 = 실제 전송 모델 하나. 수동(:choose)과 자동, 모델마다 스레드가 섞이지 않는다.

// 엔진 세션 열쇠 꼬리. 같은 열쇠면 같은 스레드를 이어 쓴다.
export function engineSuffix({manual = false, model = 'default', revision = null} = {}) {
  return (manual ? ':choose' : '') + (model === 'default' || !model ? '' : ':' + model) + (revision ? ':short-' + revision : '');
}

// 이 차례의 단계와 모델 순서. 시험지·문항 하나에서만 단계별 순서를 쓰고, 그림·수업·대화는 설정 순서 그대로.
export function planAgentStage({text, workMode, confirmed = false, editing = false, wantsDraft = false, discussOnly = false, chat, stageFor, stageOrder}) {
  const stage = confirmed ? 'draft' : stageFor(text, {editing, draft: wantsDraft, discuss: discussOnly});
  const order = ['exam', 'q'].includes(workMode) ? stageOrder(chat, stage) : chat;
  return {stage, order};
}

// 모델 하나를 시도하는 함수(ranked의 attempt). used.model은 실제로 보낸 모델과 항상 같다.
export function createAgentAttempt({agent, kind, manual, revision, text, context, turn, images, effort, order, stage, act, isCurrent, used, note, now = () => performance.now()}) {
  return async (model, n) => {
    if (!isCurrent() || act.stopping) throw Object.assign(Error('취소'), {cancelled: true});
    used.model = model;
    const engine = agent.engineFor(kind, engineSuffix({manual, model, revision}));
    used.engine = engine;
    act.engine = engine;
    let response;
    try {
      const started = now();
      response = await engine.send(text, {context, state: turn, images, models: [model], effort});
      note('agent-stage', {stage, model, ms: Math.round(now() - started), tools: response.toolLog?.map(t => t.tool)});
    } catch (error) {
      if (act.startedTool || act.steered || act.stopping) error.noRetry = true;
      throw error;
    }
    if (isFallbackFailure(response, act) && n + 1 < order.length) {
      throw Object.assign(Error(response.error || '응답 실패'), {code: response.code, response});
    }
    return response;
  };
}

// 아무것도 시작하지 않은 채 실패한 응답만 다음 모델로 넘긴다. 도구가 돌았거나 끼어들었거나 멈췄으면 넘기지 않는다.
export const isFallbackFailure = (response, act) =>
  response.status === 'failed' && !response.leak && !response.text && !act.startedTool && !act.steered && !act.stopping;

// 「다시 시도」: 늦어서 눌렀고 같은 대화이며 아직 고친 것이 없을 때만 같은 요청을 다시 보낸다.
export const shouldRetryTurn = ({retry, sameWork, changes, error, status}) =>
  !!retry && !!sameWork && !changes && (!!error || status !== 'completed');
