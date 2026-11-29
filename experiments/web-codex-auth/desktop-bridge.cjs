'use strict';
// 웹 연결의 AI 다리. 설치판(desktop/main.cjs)과 로컬 다리(scripts/local-codex-bridge.cjs)와 같은 방식으로 동작한다.
// - 대화(chat): 작업 칸마다 대화 스레드를 이어 쓴다(conversationId). 도구 없이 시작한다.
// - 분석(scene)·그림(image): 요청마다 새 일회용 스레드. 그림은 설치판처럼 직접 호출을 먼저 쓰고, 못 쓰면 Codex 차례로 넘긴다.
// - 글 읽기(read-text): 라벨 복원용. 직접 호출로 글만 돌려준다.
// - 출제 근거(exam-evidence): 설치판과 같은 검색 모듈. 이 서버에 근거 DB가 없으면 「근거 미확보」로 답한다.
// - 진행 신호: Codex 차례의 알림을 그대로 넘기고, 작업 중에는 10초마다 5e/progress를 쌓는다.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { RequestError } = require('./generation.cjs');
const { listModels, resolveSelection } = require('./model-selection.cjs');
const { buildEphemeralThreadStartParams } = require('../../desktop/ai-thread-profile.cjs');
const { createDirectImageClient } = require('../../desktop/ai-direct-image.cjs');

const LIMITS = Object.freeze({ attachments: 16, attachmentBytes: 20_000_000, requestBytes: 32_000_000, text: 1_000_000, scopes: 256, events: 4000, activePerSession: 10 });
const PROGRESS_MS = 10_000;
const TURN_HARD_LIMIT_MS = 15 * 60_000;
const DIRECT_DEFAULT_MODEL = 'gpt-6-luna';
const READ_DEFAULT_MODEL = 'gpt-6.1-sol';

function capabilities(evidenceAvailable) {
  return { chat: true, scene: true, image: true, vector: true, readText: true, conversation: true, progress: true,
    examEvidence: Boolean(evidenceAvailable), logout: true, maxAttachments: LIMITS.attachments, maxRequestBytes: LIMITS.requestBytes };
}

// The JSON schema only shapes the current scene turn; it never changes tools or the model profile.
function validatedSceneOutputSchema(value) {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) throw new RequestError(400, 'Invalid output schema');
  let nodes = 0;
  const ancestors = new Set();
  const visit = (item, depth = 0) => {
    if (++nodes > 20000 || depth > 64 || item === undefined || typeof item === 'function' || typeof item === 'symbol' || typeof item === 'bigint' || (typeof item === 'number' && !Number.isFinite(item))) throw new RequestError(400, 'Invalid output schema');
    if (item && typeof item === 'object') {
      if ((!Array.isArray(item) && Object.getPrototypeOf(item) !== Object.prototype) || ancestors.has(item)) throw new RequestError(400, 'Invalid output schema');
      ancestors.add(item);
      for (const child of Object.values(item)) visit(child, depth + 1);
      ancestors.delete(item);
    }
  };
  visit(value);
  const encoded = JSON.stringify(value);
  if (Buffer.byteLength(encoded, 'utf8') > 200000) throw new RequestError(413, 'Output schema too large');
  return JSON.parse(encoded);
}

const IMAGE_DATA = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
function attachmentData(attachment) {
  const data = typeof attachment === 'string' ? attachment : attachment?.data;
  const match = typeof data === 'string' && IMAGE_DATA.exec(data);
  if (!match) throw new RequestError(400, 'PNG/JPEG/WebP 참고 이미지가 필요합니다.');
  if (Math.floor(match[2].length * 3 / 4) > LIMITS.attachmentBytes) throw new RequestError(413, '참고 이미지가 너무 큽니다.');
  return data;
}
function validAttachments(list) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > LIMITS.attachments) throw new RequestError(400, '참고 이미지 수가 너무 많습니다.');
  return list.map(attachmentData);
}

// 세션마다 따로 있는 Codex 로그인 파일만 읽는다(값은 기록하지 않는다).
function sessionAuthReader(runtime) {
  return () => {
    const file = path.join(runtime.directory, 'codex', 'auth.json');
    let parsed;
    try { parsed = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw Object.assign(new Error('Codex 로그인 정보를 읽지 못했습니다.'), { code: 'DIRECT_AUTH' }); }
    const tokens = parsed?.tokens;
    if (!tokens?.access_token || !tokens?.account_id) throw Object.assign(new Error('Codex 로그인 정보가 없습니다.'), { code: 'DIRECT_AUTH' });
    return { accessToken: tokens.access_token, accountId: tokens.account_id };
  };
}

class DesktopBridge {
  constructor(session, { directClient, evidence, log = () => {}, progressMs = PROGRESS_MS, hardLimitMs = TURN_HARD_LIMIT_MS, takeoverWaitMs = 8000 } = {}) {
    this.session = session;
    this.scopes = new Map();
    this.threads = new Map();
    this.log = entry => { try { log(entry); } catch {} };
    this.progressMs = progressMs;
    this.hardLimitMs = hardLimitMs;
    this.takeoverWaitMs = takeoverWaitMs;
    this.evidence = evidence !== undefined ? evidence : (() => { try { return require('../../desktop/exampool-evidence.cjs'); } catch { return null; } })();
    const runtime = session.runtime;
    this.direct = directClient !== undefined ? directClient : (runtime?.directory ? createDirectImageClient({ readAuth: sessionAuthReader(runtime), timeoutMs: 100_000, retries: 1,
      log: this.log, refreshAuth: async () => { try { await runtime.rpc('account/read', { refreshToken: true }); return true; } catch { return false; } } }) : null);
    this.onNotification = message => this.route(message);
    this.onUnavailable = () => {
      for (const scope of this.scopes.values()) if (scope.active) this.endScope(scope, 'failed', 'AI 연결이 종료되었습니다. 다시 로그인해 주세요.');
    };
    runtime?.on?.('notification', this.onNotification);
    runtime?.on?.('unavailable', this.onUnavailable);
  }

  evidenceAvailable() { try { return Boolean(this.evidence?.locate?.().available); } catch { return false; } }

  async call(action, body) {
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        typeof body.clientScope !== 'string' || body.clientScope.length > 200) throw new RequestError(400, 'Invalid workspace');
    const status = await this.session.status();
    if (action === 'status') return { login: { loggedIn: status.signedIn }, server: status.signedIn, capabilities: capabilities(this.evidenceAvailable()) };
    if (!status.signedIn) throw new RequestError(401, 'ChatGPT 계정을 먼저 연결해 주세요.');
    if (action === 'models') return listModels(this.session.runtime);
    if (action === 'account') return { account: { account: { type: 'chatgpt' } }, limits: null };
    if (action === 'read-text') return this.readText(body);
    if (action === 'exam-evidence') return this.examEvidence(body);
    const scope = this.scopeFor(body.clientScope);
    if (action === 'send') return this.send(scope, body);
    if (action === 'events') return this.events(scope, body.cursor);
    if (action === 'interrupt') return this.interrupt(scope);
    throw new RequestError(404, 'Unknown bridge endpoint');
  }

  scopeFor(id) {
    if (!this.scopes.has(id)) {
      if (this.scopes.size >= LIMITS.scopes) {
        for (const [key, old] of this.scopes) {
          if (old.active) continue;
          if (old.conversationId) this.threads.delete(old.conversationId);
          this.scopes.delete(key);
          if (this.scopes.size < LIMITS.scopes * 0.75) break;
        }
      }
      if (this.scopes.size >= LIMITS.scopes) throw new RequestError(429, '열린 AI 작업이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
      this.scopes.set(id, { id, events: [], active: false, conversationId: null });
    }
    return this.scopes.get(id);
  }

  push(scope, method, params) {
    if (scope.events.length >= LIMITS.events) scope.events.splice(0, scope.events.length - LIMITS.events + 1);
    scope.events.push({ clientScope: scope.id, method, params });
  }

  route({ method, params }) {
    const threadId = params?.threadId || params?.thread?.id;
    const scope = threadId && this.threads.get(threadId);
    if (!scope || scope.threadId !== threadId || !scope.active || scope.direct) return;
    const codexTurnId = params?.turnId || params?.turn?.id;
    if (scope.codexTurnId && codexTurnId && codexTurnId !== scope.codexTurnId) return;
    if (codexTurnId && !scope.codexTurnId) scope.codexTurnId = codexTurnId;
    const item = params?.item;
    if (scope.purpose === 'scene' && item?.type === 'imageGeneration') {
      void this.interruptCodex(scope);
      this.endScope(scope, 'failed', '분석 요청에서 이미지 생성이 감지되어 중단했습니다.');
      return;
    }
    if (item?.type === 'imageGeneration' && method === 'item/completed') this.attachImage(item);
    // 화면에는 보내기 응답의 turnId 하나만 보인다(줄 서는 동안에도 같은 id).
    const forwarded = { ...params, turnId: scope.turnId, ...(params?.turn ? { turn: { ...params.turn, id: scope.turnId } } : {}) };
    this.push(scope, method, forwarded);
    if (item?.type === 'imageGeneration' && method === 'item/completed' && item.imageDataUrl && !/fail|error|cancel|interrupt/i.test(String(item.status || ''))) {
      // 설치판처럼 그림이 나오면 그 차례를 바로 마무리하고 자리를 비운다(남은 일은 끊는다).
      this.push(scope, '5e/image-finalization', { threadId, turnId: scope.turnId, state: 'confirmed', status: 'completed' });
      if (scope.purpose === 'image') { void this.interruptCodex(scope); this.endScope(scope, 'completed', null); return; }
    }
    if (method === 'turn/completed') this.finishScope(scope, params?.turn?.status || 'completed', params?.turn?.error?.message || null);
  }
  interruptCodex(scope) {
    if (!scope.threadId || !scope.codexTurnId) return Promise.resolve();
    return this.session.runtime.rpc('turn/interrupt', { threadId: scope.threadId, turnId: scope.codexTurnId }).catch(() => {});
  }

  // Codex가 저장한 그림을 세션 폴더 안에서만 읽어 데이터 주소로 붙인다.
  attachImage(item) {
    if (typeof item.imageDataUrl === 'string') return;
    if (typeof item.result === 'string' && item.result.length > 64) {
      const encoded = item.result.replace(/^data:image\/png;base64,/, '');
      if (/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) { item.imageDataUrl = 'data:image/png;base64,' + encoded; delete item.result; return; }
    }
    if (typeof item.savedPath !== 'string') return;
    try {
      const root = fs.realpathSync(this.session.runtime.directory);
      const file = fs.realpathSync(item.savedPath);
      if (file.startsWith(root + path.sep)) {
        const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[path.extname(file).toLowerCase()];
        const info = fs.statSync(file);
        if (mime && info.isFile() && info.size <= LIMITS.attachmentBytes) item.imageDataUrl = `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
      }
    } catch {}
    delete item.savedPath;
  }

  finishScope(scope, status, error) {
    clearInterval(scope.progressTimer); clearTimeout(scope.hardTimer);
    scope.progressTimer = null; scope.hardTimer = null;
    scope.active = false;
    scope.directAbort = null;
    const ticket = scope.ticket; scope.ticket = null;
    if (ticket) { if (ticket.state === 'queued') ticket.cancel(); else ticket.release(); }
    if (scope.threadId && scope.threadId !== scope.conversationId && this.threads.get(scope.threadId) === scope) this.threads.delete(scope.threadId);
    this.log({ event: 'turn-completed', purpose: scope.purpose, status, ms: scope.startedAt ? Date.now() - scope.startedAt : null, error: error ? String(error).slice(0, 200) : null });
  }
  endScope(scope, status, message) {
    if (!scope.active) return;
    const turn = { id: scope.turnId, status, ...(message ? { error: { message } } : {}) };
    this.push(scope, 'turn/completed', { threadId: scope.threadId, turnId: scope.turnId, turn });
    this.finishScope(scope, status, message);
  }

  startProgress(scope) {
    clearInterval(scope.progressTimer);
    scope.progressTimer = setInterval(() => {
      if (scope.active) this.push(scope, '5e/progress', { threadId: scope.threadId, turnId: scope.turnId, elapsedMs: Date.now() - scope.startedAt });
    }, this.progressMs);
    scope.progressTimer.unref?.();
    clearTimeout(scope.hardTimer);
    scope.hardTimer = setTimeout(() => {
      if (!scope.active) return;
      scope.directAbort?.abort();
      if (!scope.direct) void this.interruptCodex(scope);
      this.endScope(scope, 'failed', 'AI 작업 시간이 너무 오래 걸려 멈췄습니다.');
    }, this.hardLimitMs);
    scope.hardTimer.unref?.();
  }

  // 같은 칸에 새 요청이 오면 앞 요청을 끊고 잠깐 기다린 뒤 보낸다(설치판·로컬 다리와 같다).
  async takeOver(scope) {
    if (!scope.active) return;
    this.log({ event: 'takeover' });
    if (scope.directAbort) scope.directAbort.abort();
    else await Promise.race([this.interruptCodex(scope), new Promise(resolve => setTimeout(resolve, Math.min(3000, this.takeoverWaitMs)))]);
    const deadline = Date.now() + this.takeoverWaitMs;
    while (scope.active && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
    if (scope.active) this.endScope(scope, 'interrupted', null);
  }

  // 서버가 원래 쓰던 모델 확인(runtime 목록 기준)을 그대로 쓴다: 목록에 없는 모델·사고 수준·속도는 추론 전에 422.
  selection(body) {
    const requested = {};
    // 설치판처럼 추론 설정·속도가 비어 있으면(null) 모델 기본값을 쓴다.
    for (const key of ['model', 'effort', 'serviceTier']) if (body[key] !== undefined && !(key !== 'model' && body[key] === null)) requested[key] = body[key];
    return resolveSelection(this.session.runtime, requested);
  }

  scheduler() { return this.session.generations?.scheduler || null; }
  schedulerOwner() { return this.session.generations?.schedulerOwner || 'web-session'; }

  async send(scope, body) {
    if (typeof body.text !== 'string' || !body.text.trim() || body.text.length > LIMITS.text) throw new RequestError(400, '잘못된 AI 요청입니다.');
    const purpose = body.purpose === 'scene' ? 'scene' : body.purpose === 'image' ? 'image' : 'chat';
    const ephemeral = purpose !== 'chat' || body.ephemeralRender === true;
    if (body.outputSchema !== undefined && purpose !== 'scene') throw new RequestError(400, 'Output schema is only allowed for scene requests');
    const outputSchema = purpose === 'scene' ? validatedSceneOutputSchema(body.outputSchema) : undefined;
    const attachments = validAttachments(body.attachments);
    if (scope.pending) throw new RequestError(409, '이 작업 공간에서 AI 요청을 보내는 중입니다.');
    const active = [...this.scopes.values()].filter(other => other !== scope && other.active).length;
    if (active >= LIMITS.activePerSession) throw new RequestError(429, `AI 작업은 한 번에 최대 ${LIMITS.activePerSession}개까지 실행할 수 있습니다. 끝난 작업을 기다린 뒤 다시 시도해 주세요.`);
    scope.pending = true;
    try {
      await this.takeOver(scope);
      const turnId = `web-${randomUUID()}`;
      const directModel = typeof body.model === 'string' && body.model ? body.model : DIRECT_DEFAULT_MODEL;
      let direct = false;
      if (purpose === 'image' && this.direct) {
        try { this.direct.precheck({ model: directModel, text: body.text, attachments, image: true }); direct = true; }
        catch (error) { this.log({ event: 'direct-fallback', code: error?.code || 'DIRECT_UNKNOWN' }); }
      }
      const selection = direct ? null : await this.selection(body);
      const runtime = this.session.runtime;
      let threadId = direct ? turnId : null;
      if (!direct && !ephemeral) {
        if (body.resetConversation === true) { if (scope.conversationId) this.threads.delete(scope.conversationId); scope.conversationId = null; }
        const wanted = typeof body.conversationId === 'string' ? body.conversationId : null;
        if (scope.conversationId && (!wanted || wanted === scope.conversationId)) threadId = scope.conversationId;
      }
      if (!threadId) {
        const params = buildEphemeralThreadStartParams({ purpose: ephemeral ? purpose : 'chat', model: selection.model, serviceTier: selection.serviceTier, cwd: runtime.directory });
        if (!ephemeral) params.serviceName = '5e-chat';
        const started = await runtime.rpc('thread/start', params);
        threadId = started?.thread?.id;
        if (!threadId) throw new RequestError(503, 'Codex 대화를 시작하지 못했습니다.');
        if (!ephemeral) scope.conversationId = threadId;
      }
      Object.assign(scope, { events: [], active: true, purpose, startedAt: Date.now(), turnId, codexTurnId: null, threadId, direct, directAbort: null, ticket: null });
      if (!direct) this.threads.set(threadId, scope);
      this.startProgress(scope);
      const launch = () => direct ? this.launchDirect(scope, turnId, directModel, body.text, attachments)
        : this.launchTurn(scope, turnId, threadId, selection, body.text, attachments, outputSchema);
      const scheduler = this.scheduler();
      if (scheduler) {
        const ticket = scheduler.enqueue(this.schedulerOwner(), { start: launch, cancel: () => this.interrupt(scope) });
        scope.ticket = ticket;
        if (ticket.state === 'queued') this.push(scope, '5e/generation-queued', { threadId, turnId, position: scheduler.position(ticket) || 1 });
      } else launch();
      this.log({ event: 'send', purpose, model: direct ? directModel : selection.model, attachments: attachments.length, direct });
      return { threadId: ephemeral ? null : threadId, conversationId: ephemeral ? (scope.conversationId || null) : threadId,
        renderThreadId: ephemeral ? threadId : null, ephemeralRender: ephemeral, purpose, turnId };
    } catch (error) {
      this.log({ event: 'send-failed', purpose, message: String(error?.message || error).slice(0, 200) });
      if (scope.active) this.finishScope(scope, 'failed', error?.message);
      if (error instanceof RequestError) throw error;
      throw new RequestError(503, 'AI 요청을 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    } finally { scope.pending = false; }
  }

  launchTurn(scope, turnId, threadId, selection, text, attachments, outputSchema) {
    if (scope.turnId !== turnId || !scope.active) return;
    const input = [{ type: 'text', text, text_elements: [] }, ...attachments.map(url => ({ type: 'image', url }))];
    this.session.runtime.rpc('turn/start', { threadId, input, model: selection.model, effort: selection.effort, serviceTier: selection.serviceTier,
      approvalPolicy: 'never', ...(outputSchema !== undefined ? { outputSchema } : {}) }).then(result => {
      if (scope.turnId !== turnId) return;
      scope.codexTurnId = result?.turn?.id || scope.codexTurnId;
      if (!scope.codexTurnId) this.endScope(scope, 'failed', 'Codex 작업을 시작하지 못했습니다.');
      else if (!scope.active) void this.interruptCodex(scope);
    }, () => { if (scope.turnId === turnId) this.endScope(scope, 'failed', 'AI 요청을 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.'); });
  }

  launchDirect(scope, turnId, model, text, attachments) {
    if (scope.turnId !== turnId || !scope.active) return;
    const controller = new AbortController();
    scope.directAbort = controller;
    Promise.resolve().then(() => this.direct.generate({ model, text, attachments, signal: controller.signal })).then(result => {
      if (scope.turnId !== turnId || !scope.active) return;
      this.push(scope, 'item/completed', { threadId: turnId, turnId, item: { id: turnId, type: 'imageGeneration', status: 'completed', imageDataUrl: result.imageDataUrl } });
      this.push(scope, '5e/image-finalization', { threadId: turnId, turnId, state: 'confirmed', status: 'completed' });
      this.endScope(scope, 'completed', null);
    }, error => {
      if (scope.turnId !== turnId || !scope.active) return;
      const cancelled = error?.code === 'DIRECT_ABORTED' || controller.signal.aborted;
      this.endScope(scope, cancelled ? 'interrupted' : 'failed', cancelled ? null
        : error?.code === 'DIRECT_AUTH' ? '[CODEX_NOT_LOGGED_IN] ChatGPT 로그인이 만료되었습니다. 다시 로그인해 주세요.' : '그림 생성에 실패했습니다. 다른 모델로 다시 시도합니다.');
    }).catch(() => {});
  }

  events(scope, cursor = 0) {
    if (!Number.isSafeInteger(cursor) || cursor < 0) throw new RequestError(400, 'Invalid event cursor');
    const from = Math.min(cursor, scope.events.length);
    return { events: scope.events.slice(from), cursor: scope.events.length, active: scope.active };
  }

  async interrupt(scope) {
    if (!scope.active) return { ok: true, acknowledged: true };
    if (scope.directAbort) { scope.directAbort.abort(); return { ok: true, acknowledged: true }; }
    if (scope.ticket?.state === 'queued' || (!scope.direct && !scope.codexTurnId)) { this.endScope(scope, 'interrupted', null); return { ok: true, acknowledged: true }; }
    await this.interruptCodex(scope);
    this.endScope(scope, 'interrupted', null);
    return { ok: true, acknowledged: true };
  }

  async readText(body) {
    if (typeof body.text !== 'string' || !body.text || body.text.length > LIMITS.text) throw new RequestError(400, '잘못된 읽기 요청입니다.');
    const attachments = validAttachments(body.attachments);
    if (!this.direct) throw new RequestError(503, '글 읽기 연결을 준비하지 못했습니다.');
    try {
      const result = await this.direct.readText({ model: typeof body.model === 'string' && body.model ? body.model : READ_DEFAULT_MODEL, text: body.text, attachments });
      return { text: result.text };
    } catch (error) {
      this.log({ event: 'read-text-failed', code: error?.code || null });
      if (error?.code === 'DIRECT_AUTH') throw new RequestError(401, 'ChatGPT 로그인이 만료되었습니다. 다시 로그인해 주세요.');
      throw new RequestError(502, '그림 글자를 읽지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  }

  async examEvidence(body) {
    const { clientScope, ...request } = body;
    if (!this.evidence?.search) return { available: false, results: [], warning: '이 서버에는 근거 검색이 연결되어 있지 않습니다. 근거는 미확보로 남습니다.' };
    try { return await this.evidence.search(request); }
    catch (error) { return { available: false, results: [], warning: '근거 검색 실패: ' + String(error?.message || error).slice(0, 200) }; }
  }

  clear() {
    for (const scope of this.scopes.values()) { scope.directAbort?.abort(); clearInterval(scope.progressTimer); clearTimeout(scope.hardTimer); }
    this.scopes.clear();
    this.threads.clear();
  }
  close() {
    this.clear();
    this.session.runtime?.off?.('notification', this.onNotification);
    this.session.runtime?.off?.('unavailable', this.onUnavailable);
  }
}
module.exports = { DesktopBridge, capabilities, LIMITS };
