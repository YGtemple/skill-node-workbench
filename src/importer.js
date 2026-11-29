/* 导入：.md 单文件 / .zip 技能包 / .json 技能集合 / .json 任务包。
 * 解析与采纳分离；同 id 替换通过 confirm 回调确认，不静默覆盖。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.importer = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function loadDeps() {
    const G = (typeof globalThis !== 'undefined' && globalThis.SWB) || {};
    return {
      config: G.config || (typeof require === 'function' ? require('./config.js') : null),
      format: G.format || (typeof require === 'function' ? require('./format.js') : null),
      schema: G.schema || (typeof require === 'function' ? require('./schema.js') : null),
    };
  }
  const deps = loadDeps();
  const config = deps.config;
  const format = deps.format;
  const schema = deps.schema;

  function isZip(name) { return /\.zip$/i.test(name); }
  function isJson(name) { return /\.json$/i.test(name); }
  function isMarkdown(name) { return /\.(md|markdown|txt)$/i.test(name); }

  /* 读取文件文本：浏览器 File 上 text 是方法需调用；测试桩可能直接给 text 字符串。 */
  async function readText(file) {
    if (typeof file.text === 'function') return file.text();
    return file.text || '';
  }

  async function adoptOne(store, skill, confirm) {
    const check = schema.validateSkill(skill);
    if (!check.ok) return {ok: false, reason: check.errors.join('；')};
    const incoming = check.skill;
    const exist = store.getSkill(incoming.id);
    if (exist) {
      const yes = await confirm(exist, incoming);
      if (!yes) return {ok: false, reason: '已跳过同 id 技能'};
    }
    incoming.origin = incoming.origin || 'uploaded';
    const res = store.upsertSkill(incoming);
    if (!res.ok) return {ok: false, reason: res.errors.join('；')};
    if (incoming.node !== 'any' && config.NODE_MAP[incoming.node] && !(store.state.bindings[incoming.node] || []).length) {
      store.bind(incoming.node, incoming.id);
    }
    return {ok: true, skill: res.skill};
  }

  async function importMarkdown(store, file, ctx) {
    const text = await readText(file);
    const fallback = (file.name || '').replace(/\.(md|markdown|txt)$/i, '');
    const parsed = format.parseSkillMd(text, fallback);
    const res = await adoptOne(store, parsed, ctx.confirm);
    if (!res.ok) throw new Error(res.reason);
    return res.skill;
  }

  async function importZip(store, file, ctx) {
    const bytes = file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(await file.arrayBuffer());
    const entries = await format.readZip(bytes, ctx.inflateRaw);
    const bundle = format.skillsFromFiles(entries);
    const added = [];
    for (const skill of bundle.skills) {
      const res = await adoptOne(store, skill, ctx.confirm);
      if (res.ok) added.push(res.skill);
      else ctx.skipped.push({name: skill.name || skill.id, reason: res.reason});
    }
    return {added, skipped: bundle.skipped.map((name) => ({name, reason: '不含技能头/系统段落'}))};
  }

  async function importJson(store, file, ctx) {
    const data = JSON.parse(await readText(file));
    if (schema.looksLikePack(data)) {
      const res = ctx.importPack ? ctx.importPack(data) : {ok: false, errors: ['未接入任务包导入']};
      if (!res.ok) throw new Error(res.errors.join('；'));
      return {pack: res, added: []};
    }
    const check = schema.validateCollection(data);
    if (!check.ok) throw new Error(check.errors.join('；'));
    const added = [];
    for (const raw of data.skills) {
      const normalized = schema.normalizeSkill(raw);
      const res = await adoptOne(store, normalized, ctx.confirm);
      if (res.ok) added.push(res.skill);
      else ctx.skipped.push({name: normalized.name || normalized.id, reason: res.reason});
    }
    /* 集合携带绑定关系：先逐字段校验（节点白名单、字符串数组、非空去重），
     * 技能采纳完成后按包内顺序回写；缺失/非法条目记入 skipped，结构错误记入 bindingErrors。 */
    if (data.bindings != null) {
      const bCheck = schema.validateBindings(data.bindings);
      ctx.bindingErrors = ctx.bindingErrors || [];
      ctx.bindingErrors.push(...bCheck.errors);
      for (const [nodeId, ids] of Object.entries(bCheck.normalized)) {
        const res = store.replaceBindings(nodeId, ids);
        for (const id of res.missing) {
          ctx.skipped.push({name: id, reason: `集合绑定指向不存在的技能：${id}`});
        }
        for (const reason of (res.invalid || [])) {
          ctx.skipped.push({name: nodeId, reason});
        }
      }
    }
    return {added, skipped: [], bindingErrors: ctx.bindingErrors || []};
  }

  async function importFiles(store, files, options) {
    const ctx = Object.assign({
      confirm: async () => true,
      inflateRaw: null,
      importPack: null,
    }, options || {});
    ctx.skipped = [];
    const summary = {added: [], errors: [], skipped: ctx.skipped, packs: []};

    for (const file of Array.from(files || [])) {
      try {
        if (isZip(file.name)) {
          if (!ctx.inflateRaw) throw new Error('当前环境不支持 zip 解压，请改用 .md 或 .json');
          const res = await importZip(store, file, ctx);
          summary.added.push(...res.added);
          summary.skipped.push(...res.skipped);
        } else if (isJson(file.name)) {
          const res = await importJson(store, file, ctx);
          summary.added.push(...(res.added || []));
          if (res.pack) summary.packs.push(res.pack);
          for (const message of (res.bindingErrors || [])) {
            summary.errors.push({name: file.name, message});
          }
        } else if (isMarkdown(file.name)) {
          const skill = await importMarkdown(store, file, ctx);
          summary.added.push(skill);
        } else {
          throw new Error('只支持 .md / .zip / .json');
        }
      } catch (err) {
        summary.errors.push({name: file.name, message: err.message});
      }
    }
    return summary;
  }

  return {importFiles, adoptOne};
});
