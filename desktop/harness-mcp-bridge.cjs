// 1.8.0 출제 하네스 — 바깥 에이전트(Antigravity·Claude Code)에게 5E 도구를 넘기는 공용 MCP 다리(12-11).
//
// 127.0.0.1에만 열고, 대화마다 다른 주소(/mcp/<무작위>)와 앱이 켜질 때마다 새로 만드는 비밀 토큰(Bearer)을 요구한다.
// Streamable HTTP 중 JSON 응답만 쓴다(SSE 없음). 도구는 화면(하네스)이 실행하고, 결과는 onCall이 돌려준다.
const http = require("node:http");
const crypto = require("node:crypto");

const MCP_NAME = "fivee";
const LIMITS = Object.freeze({
  tools: 40, toolName: /^[a-z][a-z0-9_]{0,39}$/, toolDescription: 1200, toolSchemaBytes: 8000,
  conversation: 128, text: 60_000, instructions: 12_000, context: 20_000, toolResult: 60_000, toolImage: 4_000_000,
  rpcMs: 60_000, toolCallMs: 15 * 60_000, turnMs: 45 * 60_000, toolCallsPerTurn: 60,
});

function fail(code, message) { return Object.assign(new Error(message), { code }); }
function str(value, max) { return typeof value === "string" && value.length <= max; }
function cleanTools(tools) {
  if (!Array.isArray(tools) || !tools.length || tools.length > LIMITS.tools) throw fail("HARNESS_BAD_TOOLS", "도구 목록이 비었거나 너무 많습니다.");
  const seen = new Set();
  return tools.map(tool => {
    if (!tool || !LIMITS.toolName.test(String(tool.name || "")) || seen.has(tool.name)) throw fail("HARNESS_BAD_TOOLS", "도구 이름이 올바르지 않습니다.");
    if (!str(tool.description, LIMITS.toolDescription) || !tool.description) throw fail("HARNESS_BAD_TOOLS", `${tool.name}: 설명이 없거나 너무 깁니다.`);
    const schema = tool.inputSchema && typeof tool.inputSchema === "object" && !Array.isArray(tool.inputSchema) ? tool.inputSchema : null;
    if (!schema || schema.type !== "object" || JSON.stringify(schema).length > LIMITS.toolSchemaBytes) throw fail("HARNESS_BAD_TOOLS", `${tool.name}: 입력 틀이 올바르지 않습니다.`);
    seen.add(tool.name);
    return { name: tool.name, description: tool.description, inputSchema: schema };
  });
}

// 도구 결과 → MCP content. __images(data:image URL, 최대 3장)는 그림으로 넘긴다.
function toolResultContent(payload) {
  let result = payload?.result, images = [];
  if (result && typeof result === "object" && Array.isArray(result.__images)) {
    images = result.__images.filter(d => typeof d === "string" && /^data:image\/(png|jpeg|webp);base64,/.test(d) && d.length <= LIMITS.toolImage).slice(0, 3);
    const { __images, ...rest } = result; result = rest;
  }
  let text; try { text = typeof result === "string" ? result : JSON.stringify(result ?? { ok: true }); } catch { text = '{"error":"결과를 글로 바꾸지 못했습니다."}'; }
  if (text.length > LIMITS.toolResult) text = text.slice(0, LIMITS.toolResult) + "…(잘림)";
  const content = [{ type: "text", text }];
  for (const url of images) { const m = /^data:(image\/[a-z]+);base64,(.*)$/.exec(url); if (m) content.push({ type: "image", mimeType: m[1], data: m[2] }); }
  return { content, isError: payload?.ok === false };
}
const errorContent = message => ({ content: [{ type: "text", text: JSON.stringify({ error: message }) }], isError: true });

// onCall(route, toolName, args) → MCP 결과. open()은 ACP 꼴(server)과 Claude Code --mcp-config 꼴(claudeConfig)을 함께 돌려준다.
function createMcpBridge({ onCall, log = () => {}, logEvent = "harness-mcp-listen" }) {
  const token = crypto.randomBytes(24).toString("hex");
  const routes = new Map(); // key → { key, tools, conversation }
  let server = null, port = 0, starting = null;
  const reply = (res, status, body) => { res.writeHead(status, body ? { "content-type": "application/json" } : {}); res.end(body ? JSON.stringify(body) : undefined); };
  async function handle(route, msg) {
    const ok = result => ({ jsonrpc: "2.0", id: msg.id, result });
    const err = (code, message) => ({ jsonrpc: "2.0", id: msg.id, error: { code, message } });
    switch (msg.method) {
      case "initialize": return ok({ protocolVersion: typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: { name: MCP_NAME, title: "5E", version: "1.8.0" }, instructions: "5E 시험지·문항·근거를 다루는 도구입니다." });
      case "ping": return ok({});
      case "tools/list": return ok({ tools: route.tools });
      case "tools/call": {
        const name = msg.params?.name;
        if (!route.tools.some(t => t.name === name)) return ok(errorContent("등록되지 않은 도구입니다."));
        const out = await onCall(route, name, msg.params?.arguments && typeof msg.params.arguments === "object" ? msg.params.arguments : {});
        return ok(out);
      }
      default: return err(-32601, "지원하지 않는 요청입니다.");
    }
  }
  async function ensure() {
    if (server) return;
    if (!starting) starting = new Promise((resolve, reject) => {
      const s = http.createServer((req, res) => {
        const m = /^\/mcp\/([a-f0-9]{16,64})$/.exec(req.url || ""), route = m && routes.get(m[1]);
        if (req.headers.authorization !== `Bearer ${token}` || !route) return reply(res, 404);
        if (req.method === "DELETE") return reply(res, 200);
        if (req.method !== "POST") return reply(res, 405);
        let body = ""; req.setEncoding("utf8");
        req.on("data", c => { body += c; if (body.length > 2_000_000) req.destroy(); });
        req.on("end", async () => {
          let msg; try { msg = JSON.parse(body); } catch { return reply(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }); }
          const list = Array.isArray(msg) ? msg : [msg];
          const answers = (await Promise.all(list.map(x => x && x.id != null && typeof x.method === "string" ? handle(route, x) : null))).filter(Boolean);
          if (!answers.length) return reply(res, 202);
          reply(res, 200, Array.isArray(msg) ? answers : answers[0]);
        });
      });
      s.requestTimeout = 0; s.headersTimeout = 60_000; s.keepAliveTimeout = 5_000;
      s.on("error", e => { starting = null; reject(e); });
      s.listen(0, "127.0.0.1", () => { server = s; port = s.address().port; log({ event: logEvent, port }); resolve(); });
    });
    await starting;
  }
  return {
    ensure,
    open(conversation, tools) {
      const key = crypto.randomBytes(12).toString("hex"), url = `http://127.0.0.1:${port}/mcp/${key}`;
      routes.set(key, { key, conversation, tools });
      return {
        key,
        server: { type: "http", name: MCP_NAME, url, headers: [{ name: "Authorization", value: `Bearer ${token}` }] },
        claudeConfig: { mcpServers: { [MCP_NAME]: { type: "http", url, headers: { Authorization: `Bearer ${token}` } } } },
      };
    },
    close(key) { routes.delete(key); },
    stop() { routes.clear(); try { server?.close(); } catch {} server = null; starting = null; },
  };
}

module.exports = { MCP_NAME, LIMITS, fail, str, cleanTools, toolResultContent, errorContent, createMcpBridge };
