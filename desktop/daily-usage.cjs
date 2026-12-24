'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const endpoint = 'https://5e-desktop-usage.5e-desktop.workers.dev/api/desktop-usage';
const featureEndpoint = 'https://5e-stats.5e-desktop.workers.dev/api/stats';
const koreanDay = time => new Date(time + 9 * 3600000).toISOString().slice(0, 10);

async function profile(file) {
  try {
    const value = JSON.parse(await fs.readFile(file, 'utf8'));
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value.id)) {
      throw new TypeError('이용 집계 번호 형식 오류');
    }
    return { id:value.id, day:value.day, off:value.off === true };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const value = { id:randomUUID(), day:'', off:false };
    await fs.writeFile(file, JSON.stringify(value), { flag:'wx', mode:0o600 });
    return value;
  }
}

function dailyUsage({ app, env = process.env, clock = Date.now, send = globalThis.fetch }) {
  if (!app.isPackaged || env.FIVE_E_SMOKE_TEST || env.FIVE_E_SMOKE_USER_DATA || env.FIVE_E_DEV_USER_DATA ||
      env.FIVE_E_DISABLE_USAGE === '1' || env.DO_NOT_TRACK === '1' || env.NODE_ENV === 'test') {
    return { attach() {}, enabled: async () => null, setEnabled: async () => null, sendFeatures: async () => false };
  }
  const file = () => path.join(app.getPath('userData'), 'daily-usage.json');
  let inFlight = false, nextTry = 0, loading, saving = Promise.resolve();
  const load = () => (loading ??= profile(file()).catch(error => {
    loading = undefined;
    throw error;
  }));
  const save = state => (saving = saving.catch(() => {}).then(async () => {
    await fs.writeFile(file() + '.tmp', JSON.stringify(state), { mode:0o600 });
    await fs.rename(file() + '.tmp', file());
  }));

  async function active() {
    const now = clock();
    const day = koreanDay(now);
    if (inFlight || now < nextTry) return;
    inFlight = true;
    try {
      const state = await load();
      if (state.off || state.day === day) return;
      const response = await send(endpoint, {
        method:'POST', credentials:'omit', redirect:'error', signal:AbortSignal.timeout(4000),
        headers:{ 'Content-Type':'application/json', 'X-5E-Desktop':'1' },
        body:JSON.stringify({ visitorId:state.id }),
      });
      if (!response.ok || (await response.json()).date !== day) {
        nextTry = now + 300000;
        return;
      }
      state.day = day;
      await save(state);
    } catch (error) {
      // 오프라인·읽기 전용 환경에서는 다음 사용 때만 재시도한다. 시작과 종료는 집계를 기다리지 않는다.
      nextTry = now + 300000;
    } finally {
      inFlight = false;
    }
  }

  return {
    attach(window) {
      const contents = window.webContents;
      const focus = () => {
        if (!window.isDestroyed() && window.isVisible() && window.isFocused()) return active();
      };
      contents.once('did-finish-load', () => {
        window.on('focus', focus);
        contents.on('before-input-event', focus);
        contents.on('before-mouse-event', (_event, input) => {
          if (input.type === 'mouseDown') return focus();
        });
        return focus();
      });
    },
    async sendFeatures({ active, spots, results } = {}) {
      const response = await send(featureEndpoint, {
        method:'POST', credentials:'omit', redirect:'error', signal:AbortSignal.timeout(8000),
        headers:{ 'Content-Type':'application/json', 'X-5E-Desktop':'1' },
        body:JSON.stringify({ source:'desktop', os:process.platform === 'win32' ? 'win' : 'mac', version:app.getVersion().match(/^\d+\.\d+\.\d+/)?.[0], active, spots, results }),
      });
      return response.ok;
    },
    enabled: async () => !(await load()).off,
    async setEnabled(on) {
      const state = await load();
      const before = state.off;
      state.off = !on;
      try {
        await save(state);
      } catch (error) {
        state.off = before;
        throw error;
      }
      return on;
    },
  };
}
module.exports = { dailyUsage };
