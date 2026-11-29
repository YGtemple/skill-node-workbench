/* 状态与持久化：技能、绑定、参数、通道、运行记录。
 * 状态变更集中在本模块；视图只读取与调用动作，不直接改状态。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.store = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function loadDeps() {
    const G = (typeof globalThis !== 'undefined' && globalThis.SWB) || {};
    return {
      config: G.config || (typeof require === 'function' ? require('./config.js') : null),
      format: G.format || (typeof require === 'function' ? require('./format.js') : null),
      schema: G.schema || (typeof require === 'function' ? require('./schema.js') : null),
      catalog: G.catalog || (typeof require === 'function' ? require('./catalog.js') : null),
    };
  }

  function memoryStorage() {
    const box = new Map();
    return {
      getItem: (k) => (box.has(k) ? box.get(k) : null),
      setItem: (k, v) => { box.set(k, String(v)); },
      removeItem: (k) => { box.delete(k); },
    };
  }

  function defaultStorage() {
    if (typeof localStorage !== 'undefined') return localStorage;
    return memoryStorage();
  }

  function createStore(options) {
    const deps = loadDeps();
    const config = (options && options.config) || deps.config;
    const format = (options && options.format) || deps.format;
    const schema = (options && options.schema) || deps.schema;
    const catalog = (options && options.catalog) || deps.catalog;
    const storage = (options && options.storage) || defaultStorage();

    const state = {
      view: 'pipeline',
      selectedNode: 'analysis',
      skills: [],
      bindings: {},
      brief: '用名场面穿越的方式，让 3800 吨门机与愚公移山同框，收尾落到新中式起重机的真实参数。',
      params: Object.assign({}, config.DEFAULT_PARAMS),
      channel: {base_url: '', model: '', api_key: ''},
      run: null,
      editing: null,
      busy: false,
      notices: [],
    };

    function builtinSkills() {
      const mdList = (catalog && catalog.BUILTIN_SKILL_MD) || [];
      return mdList.map((md, i) => {
        const s = format.parseSkillMd(md, '内置技能' + (i + 1));
        s.origin = 'builtin';
        return s;
      });
    }

    function pushNotice(kind, message) {
      state.notices.push({kind, message, at: new Date().toISOString()});
      if (state.notices.length > 20) state.notices.shift();
    }

    function cleanBindings() {
      const ids = new Set(state.skills.map((s) => s.id));
      for (const n of config.SKILL_NODE_IDS) {
        state.bindings[n] = (state.bindings[n] || []).filter((id) => ids.has(id));
      }
    }

    function defaultBindings() {
      const out = {};
      for (const n of config.SKILL_NODES) {
        const cands = state.skills.filter((s) => s.node === n.id).sort((a, b) => a.order - b.order);
        out[n.id] = cands.slice(0, 1).map((s) => s.id);
      }
      state.bindings = out;
    }

    function load() {
      const builtin = builtinSkills();
      let saved = null;
      try {
        const raw = storage.getItem(config.STORAGE_KEY);
        saved = raw ? JSON.parse(raw) : null;
      } catch {
        pushNotice('error', '本机存储内容损坏，已按默认状态载入。');
        saved = null;
      }

      const merged = builtin.slice();
      if (saved && Array.isArray(saved.skills)) {
        for (const raw of saved.skills) {
          const check = schema.validateSkill(raw);
          if (!check.ok) { pushNotice('warn', `跳过无效技能：${check.errors.join('；')}`); continue; }
          const skill = check.skill;
          const idx = merged.findIndex((x) => x.id === skill.id);
          if (idx >= 0) merged[idx] = Object.assign({}, merged[idx], skill);
          else merged.push(skill);
        }
        if (saved.bindings && typeof saved.bindings === 'object') state.bindings = saved.bindings;
        if (typeof saved.brief === 'string' && saved.brief) state.brief = saved.brief;
        if (saved.params) state.params = Object.assign(state.params, saved.params);
        if (saved.channel) state.channel = Object.assign(state.channel, saved.channel);
      }
      state.skills = merged;
      if (!Object.keys(state.bindings).length) defaultBindings();
      cleanBindings();
      return state;
    }

    function persist() {
      const payload = {
        schemaVersion: config.PACK_SCHEMA_VERSION,
        savedAt: new Date().toISOString(),
        skills: state.skills,
        bindings: state.bindings,
        brief: state.brief,
        params: state.params,
        channel: state.channel,
      };
      try {
        storage.setItem(config.STORAGE_KEY, JSON.stringify(payload));
        return true;
      } catch {
        pushNotice('error', '本机存储写入失败（可能已满或被禁用），改动仅保留在当前页面。');
        return false;
      }
    }

    /* ---------- 技能 ---------- */
    function getSkill(id) { return state.skills.find((s) => s.id === id) || null; }

    function upsertSkill(skill) {
      const check = schema.validateSkill(skill);
      if (!check.ok) return {ok: false, errors: check.errors};
      const idx = state.skills.findIndex((x) => x.id === check.skill.id);
      if (idx >= 0) state.skills[idx] = check.skill;
      else state.skills.push(check.skill);
      cleanBindings();
      return {ok: true, skill: check.skill};
    }

    function removeSkill(id) {
      state.skills = state.skills.filter((x) => x.id !== id);
      cleanBindings();
    }

    function restoreBuiltin() {
      const builtin = builtinSkills();
      for (const b of builtin) {
        const idx = state.skills.findIndex((x) => x.id === b.id);
        if (idx >= 0) state.skills[idx] = b;
        else state.skills.push(b);
      }
      cleanBindings();
    }

    /* ---------- 绑定 ---------- */
    function boundSkills(nodeId) {
      return (state.bindings[nodeId] || []).map(getSkill).filter(Boolean);
    }
    function primarySkill(nodeId) { return boundSkills(nodeId)[0] || null; }

    function candidatesFor(nodeId) {
      return state.skills
        .filter((s) => s.node === nodeId || s.node === 'any')
        .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    }

    function bind(nodeId, skillId) {
      if (!config.NODE_MAP[nodeId]) return false;
      const list = state.bindings[nodeId] || [];
      if (!list.includes(skillId)) state.bindings[nodeId] = list.concat([skillId]);
      return true;
    }
    function unbind(nodeId, skillId) {
      state.bindings[nodeId] = (state.bindings[nodeId] || []).filter((x) => x !== skillId);
    }
    /* 按导入集合的顺序整体回写某节点绑定；节点/类型非法时返回 invalid，
     * 指向缺失技能的 id 被过滤并返回 missing，去重保序。 */
    function replaceBindings(nodeId, ids) {
      if (!config.NODE_MAP[nodeId]) return {ok: false, missing: [], invalid: [`节点不合法：${nodeId}`]};
      if (!Array.isArray(ids)) return {ok: false, missing: [], invalid: ['绑定必须是技能 id 数组']};
      const list = [];
      for (const x of ids) {
        if (typeof x !== 'string' || !x.trim()) continue;
        const t = x.trim();
        if (!list.includes(t)) list.push(t);
      }
      const existing = state.skills.map((s) => s.id);
      const missing = list.filter((id) => !existing.includes(id));
      const kept = list.filter((id) => existing.includes(id));
      state.bindings[nodeId] = kept;
      return {ok: true, missing, invalid: []};
    }
    function move(nodeId, skillId, direction) {
      const list = state.bindings[nodeId] || [];
      const idx = list.indexOf(skillId);
      const to = direction === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || to < 0 || to >= list.length) return false;
      list.splice(to, 0, list.splice(idx, 1)[0]);
      return true;
    }

    /* ---------- 通道 ---------- */
    function channelReady() {
      return Boolean(state.channel.base_url && state.channel.model && state.channel.api_key);
    }
    function setChannel(partial) {
      state.channel = {
        base_url: String(partial.base_url || '').trim(),
        model: String(partial.model || '').trim(),
        api_key: String(partial.api_key || '').trim(),
      };
    }
    function clearChannel() { state.channel = {base_url: '', model: '', api_key: ''}; }

    /* ---------- 运行记录 ---------- */
    function setRun(run) { state.run = run; }
    function clearRun() { state.run = null; }

    return {
      state, config, storage,
      load, persist, pushNotice,
      getSkill, upsertSkill, removeSkill, restoreBuiltin,
      boundSkills, primarySkill, candidatesFor,
      bind, unbind, replaceBindings, move, defaultBindings, cleanBindings,
      channelReady, setChannel, clearChannel,
      setRun, clearRun,
    };
  }

  return {createStore, memoryStorage, defaultStorage};
});
