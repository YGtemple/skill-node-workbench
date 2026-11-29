/* 校验与清洗：技能 schema、技能集合、任务包；敏感字段剥离。
 * 纯函数，浏览器与 Node 共用。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.schema = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function loadConfig() {
    if (typeof globalThis !== 'undefined' && globalThis.SWB && globalThis.SWB.config) return globalThis.SWB.config;
    if (typeof require === 'function') { try { return require('./config.js'); } catch { return null; } }
    return null;
  }
  const cfg = loadConfig();

  const NODE_IDS = cfg ? cfg.SKILL_NODE_IDS : [];
  const ALLOWED_NODES = cfg ? cfg.ALLOWED_NODES : [];
  const ALLOWED_KINDS = cfg ? cfg.ALLOWED_KINDS : [];
  const KNOWN = cfg ? cfg.KNOWN_PLACEHOLDERS : [];

  const ID_RE = /^[a-z0-9一-龥][a-z0-9一-龥_-]*$/;
  const SECRET_KEY_RE = /^(api[_-]?key|key|token|secret|password|authorization|access[_-]?token)$/i;

  function isObject(v) { return v != null && typeof v === 'object' && !Array.isArray(v); }

  function normalizeSkill(raw) {
    const r = isObject(raw) ? raw : {};
    const list = Array.isArray(r.tags) ? r.tags : (typeof r.tags === 'string' ? r.tags : '');
    return {
      id: String(r.id || '').trim(),
      name: String(r.name || '').trim(),
      node: String(r.node || 'any').trim(),
      kind: String(r.kind || 'text').trim(),
      version: String(r.version || '1.0').trim(),
      order: Number.isFinite(Number(r.order)) ? Math.max(1, Math.floor(Number(r.order))) : 1,
      tags: typeof list === 'string' ? list.split(/[,，]/).map((x) => x.trim()).filter(Boolean) : list.map(String).filter(Boolean),
      summary: String(r.summary || '').trim(),
      system: String(r.system || '').trim(),
      template: String(r.template || '').trim(),
      check: String(r.check || '').trim(),
      origin: r.origin === 'builtin' ? 'builtin' : 'uploaded',
      raw: typeof r.raw === 'string' ? r.raw : '',
    };
  }

  function validateSkill(input) {
    const errors = [];
    const warnings = [];
    const skill = normalizeSkill(input);

    if (!skill.id) errors.push('技能缺少 id');
    else if (!ID_RE.test(skill.id)) errors.push(`id 只能含小写字母、数字、中文、下划线或连字符：${skill.id}`);
    if (!skill.name) errors.push('技能缺少名称');
    if (!ALLOWED_NODES.includes(skill.node)) errors.push(`node 不合法：${skill.node}`);
    if (!ALLOWED_KINDS.includes(skill.kind)) warnings.push(`kind 非标准值：${skill.kind}`);
    if (!skill.version) errors.push('技能缺少版本号');
    if (!skill.system && !skill.template) errors.push('至少需要「## 系统提示词」或「## 模板」段落');

    const ph = [];
    for (const t of [skill.system, skill.template]) {
      const re = /\{\{\s*([^{}]+?)\s*\}\}/g;
      let m;
      while ((m = re.exec(t || ''))) if (!ph.includes(m[1])) ph.push(m[1]);
    }
    for (const p of ph) {
      const head = p.split('.')[0];
      if (KNOWN.length && !KNOWN.includes(head)) warnings.push(`占位符 ${p} 不是已知输入/上游节点键`);
    }
    return {ok: errors.length === 0, errors, warnings, skill};
  }

  function validateCollection(data) {
    const errors = [];
    if (!isObject(data)) return {ok: false, errors: ['集合必须是 JSON 对象']};
    if (!Array.isArray(data.skills)) errors.push('集合缺少 skills 数组');
    return {ok: errors.length === 0, errors};
  }

  /* 集合 bindings 逐字段结构化校验：节点 id 白名单、值为字符串数组、非空、去重保序。 */
  function validateBindings(bindings) {
    const errors = [];
    const normalized = {};
    if (bindings == null) return {ok: true, errors, normalized};
    if (!isObject(bindings)) return {ok: false, errors: ['bindings 必须是对象'], normalized};
    for (const [nodeId, ids] of Object.entries(bindings)) {
      if (!NODE_IDS.includes(nodeId)) { errors.push(`绑定节点不合法：${nodeId}`); continue; }
      if (!Array.isArray(ids)) { errors.push(`节点 ${nodeId} 的绑定必须是技能 id 数组`); continue; }
      const list = [];
      ids.forEach((id, i) => {
        if (typeof id !== 'string' || !id.trim()) { errors.push(`${nodeId} 第 ${i + 1} 项绑定技能 id 必须是非空字符串`); return; }
        if (!list.includes(id)) list.push(id.trim());
      });
      normalized[nodeId] = list;
    }
    return {ok: errors.length === 0, errors, normalized};
  }

  function validatePack(data) {
    const errors = [];
    if (!isObject(data)) return {ok: false, errors: ['任务包必须是 JSON 对象']};
    if (!Array.isArray(data.steps)) errors.push('任务包缺少 steps 数组');
    if (Array.isArray(data.steps)) {
      data.steps.forEach((s, i) => {
        if (!isObject(s)) { errors.push(`第 ${i + 1} 步不是对象`); return; }
        if (s.node && !NODE_IDS.includes(s.node)) errors.push(`第 ${i + 1} 步节点不合法：${s.node}`);
      });
    }
    return {ok: errors.length === 0, errors};
  }

  /* 深拷贝并剥离疑似凭据字段；导出物绝不携带密钥。 */
  function redactSecrets(value) {
    if (Array.isArray(value)) return value.map(redactSecrets);
    if (isObject(value)) {
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        if (SECRET_KEY_RE.test(k)) continue;
        out[k] = redactSecrets(v);
      }
      return out;
    }
    return value;
  }

  function looksLikePack(data) {
    if (!isObject(data) || !Array.isArray(data.steps)) return false;
    if (data.kind === 'skill-node-task-pack') return true;
    return !Array.isArray(data.skills);
  }

  return {
    normalizeSkill, validateSkill, validateCollection, validateBindings, validatePack,
    redactSecrets, looksLikePack, ID_RE,
  };
});
