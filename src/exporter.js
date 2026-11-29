/* 导出与任务包：技能集合、单技能 Markdown、任务包构建/校验/导入。
 * 所有导出物经 schema.redactSecrets 剥离凭据字段；不携带通道 Key 与运行敏感信息。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.exporter = api;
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

  function skillManifest(skill) {
    return {
      id: skill.id, name: skill.name, node: skill.node, kind: skill.kind,
      version: skill.version, order: skill.order, tags: skill.tags,
      markdown: format.serializeSkill(skill),
    };
  }

  function buildSkillCollection(store) {
    const payload = {
      schemaVersion: config.PACK_SCHEMA_VERSION,
      appVersion: config.APP_VERSION,
      exportedAt: new Date().toISOString(),
      skills: store.state.skills.map((s) => ({
        id: s.id, name: s.name, node: s.node, kind: s.kind, version: s.version,
        order: s.order, tags: s.tags, summary: s.summary, system: s.system,
        template: s.template, check: s.check,
      })),
      bindings: store.state.bindings,
    };
    return schema.redactSecrets(payload);
  }

  function stepPrompt(step) {
    return (step.system ? step.system + '\n\n' : '') + (step.prompt || '');
  }

  function buildPack(store, run) {
    const state = store.state;
    const sourceRun = run || state.run;
    let steps;
    if (sourceRun && Array.isArray(sourceRun.steps) && sourceRun.steps.length) {
      steps = sourceRun.steps.map((s) => ({
        node: s.node,
        nodeName: s.nodeName,
        skill: s.skill || null,
        prompt: stepPrompt(s),
        output: s.output || '',
        error: s.error || '',
      }));
    } else {
      steps = config.SKILL_NODES.map((n) => {
        const primary = store.primarySkill(n.id);
        return {
          node: n.id,
          nodeName: n.name,
          skill: primary ? {id: primary.id, name: primary.name, version: primary.version} : null,
          prompt: '',
          output: '',
          error: primary ? '' : '该节点未绑定技能',
        };
      });
    }

    const payload = {
      schemaVersion: config.PACK_SCHEMA_VERSION,
      appVersion: config.APP_VERSION,
      kind: 'skill-node-task-pack',
      generatedAt: new Date().toISOString(),
      brief: state.brief,
      params: Object.assign({}, state.params),
      mode: sourceRun ? sourceRun.mode : 'assemble',
      skills: state.skills.map(skillManifest),
      steps,
      notes: '每一步的技能与提示词都在 steps 里；替换技能只需换对应节点的 skill，不影响其他环节。包内不含任何接口密钥。',
    };
    return schema.redactSecrets(payload);
  }

  function importPack(data) {
    const check = schema.validatePack(data);
    if (!check.ok) return {ok: false, errors: check.errors};
    const pack = schema.redactSecrets({
      schemaVersion: data.schemaVersion || config.PACK_SCHEMA_VERSION,
      kind: data.kind || 'skill-node-task-pack',
      brief: typeof data.brief === 'string' ? data.brief : '',
      params: data.params || {},
      mode: data.mode || 'assemble',
      skills: Array.isArray(data.skills) ? data.skills : [],
      steps: data.steps.map((s) => ({
        node: s.node, nodeName: s.nodeName || '', skill: s.skill || null,
        prompt: s.prompt || '', output: s.output || '', error: s.error || '',
      })),
    });
    return {ok: true, pack, errors: []};
  }

  /* 把任务包还原为只读运行记录（不恢复通道、不恢复凭据）。 */
  function restoreRunFromPack(pack) {
    return {
      schemaVersion: pack.schemaVersion || config.PACK_SCHEMA_VERSION,
      appVersion: config.APP_VERSION,
      mode: pack.mode || 'assemble',
      brief: pack.brief || '',
      params: Object.assign({}, pack.params),
      startedAt: pack.generatedAt || null,
      finishedAt: null,
      restoredFromPack: true,
      steps: (pack.steps || []).map((s) => ({
        node: s.node, nodeName: s.nodeName || '', skill: s.skill || null,
        system: '', prompt: s.prompt || '', output: s.output || '', error: s.error || '',
      })),
      outputs: {},
    };
  }

  function collectionToJSON(store) {
    return JSON.stringify(buildSkillCollection(store), null, 2);
  }
  function packToJSON(pack) {
    return JSON.stringify(pack, null, 2);
  }
  function skillToMarkdown(skill) {
    return format.serializeSkill(skill);
  }

  return {
    buildSkillCollection, buildPack, importPack, restoreRunFromPack,
    collectionToJSON, packToJSON, skillToMarkdown, skillManifest,
  };
});
