/* 节点编排：变量装配、提示词组装、流水线执行（本地装配 / 模型通道）。
 * 不直接操作 DOM；通道以依赖注入方式传入，便于在 Node 下用替身测试。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.orchestrator = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function loadDeps() {
    const G = (typeof globalThis !== 'undefined' && globalThis.SWB) || {};
    return {
      config: G.config || (typeof require === 'function' ? require('./config.js') : null),
      format: G.format || (typeof require === 'function' ? require('./format.js') : null),
    };
  }
  const deps = loadDeps();
  const config = deps.config;
  const format = deps.format;

  function buildVars(state, nodeId) {
    const vars = {
      brief: state.brief,
      style: state.params.style,
      ratio: state.params.ratio,
      duration: state.params.duration,
      sceneCount: state.params.sceneCount,
    };
    for (const n of config.SKILL_NODES) {
      const out = state.run && state.run.outputs ? state.run.outputs[n.id] : '';
      vars[n.id] = out || `${config.PLACEHOLDER_PREFIX}${n.name}${config.PLACEHOLDER_SUFFIX}`;
    }
    return vars;
  }

  function assembleSkill(skill, vars) {
    return {
      system: format.renderTemplate(skill.system || '', vars),
      prompt: format.renderTemplate(skill.template || '', vars),
    };
  }

  function libraryFilter(skills, bindings, nodeFilter, keyword) {
    const kw = String(keyword || '').trim().toLowerCase();
    return skills.filter((s) => {
      if (nodeFilter && s.node !== nodeFilter) return false;
      if (!kw) return true;
      return [s.name, s.id, s.summary, (s.tags || []).join(' '), s.node]
        .join(' ').toLowerCase().includes(kw);
    });
  }

  /* 执行流水线。
   * options: { mode: 'assemble'|'live', inputs, channel, signal, onStep(step, run) }
   * assemble 模式产出的是显式占位符，绝不伪造成模型结果；live 模式逐节点真实调用，
   * 失败只记录错误与失败占位，不生成假产出。 */
  async function runPipeline(store, options) {
    const state = store.state;
    const hasChannel = Boolean(options.channel) || store.channelReady();
    const mode = options.mode === 'live' && hasChannel ? 'live' : 'assemble';
    const inputs = options.inputs || {};

    state.brief = inputs.brief != null ? inputs.brief : state.brief;
    state.params = Object.assign({}, state.params, {
      style: inputs.style || state.params.style,
      ratio: inputs.ratio || state.params.ratio,
      duration: Number(inputs.duration) || state.params.duration,
      sceneCount: Number(inputs.sceneCount) || state.params.sceneCount,
    });

    const run = {
      schemaVersion: config.PACK_SCHEMA_VERSION,
      appVersion: config.APP_VERSION,
      mode,
      brief: state.brief,
      params: Object.assign({}, state.params),
      startedAt: new Date().toISOString(),
      finishedAt: null,
      steps: [],
      outputs: {},
    };
    state.run = run;

    for (const node of config.SKILL_NODES) {
      if (options.signal && options.signal.aborted) {
        run.cancelled = true;
        break; // 取消后提前结束，不再把剩余节点压成「已取消」占位步骤
      }
      const skill = store.primarySkill(node.id);
      const vars = buildVars(state, node.id);
      const step = {
        node: node.id,
        nodeName: node.name,
        skill: skill ? {id: skill.id, name: skill.name, version: skill.version} : null,
        system: '', prompt: '', output: '', error: '',
      };

      if (!skill) {
        step.error = '该节点未绑定技能';
        run.steps.push(step);
        if (options.onStep) options.onStep(step, run);
        continue;
      }

      const assembled = assembleSkill(skill, vars);
      step.system = assembled.system;
      step.prompt = assembled.prompt;

      if (mode === 'live') {
        try {
          const reply = await options.channel.chat(store.state.channel, {
            system: assembled.system,
            user: assembled.prompt,
            signal: options.signal,
          });
          step.output = String(reply.content || '').trim();
          run.outputs[node.id] = step.output;
        } catch (err) {
          step.error = err && err.message ? err.message : String(err);
          const failedPlaceholder = `${config.PLACEHOLDER_PREFIX}${node.name}调用失败${config.PLACEHOLDER_SUFFIX}`;
          run.outputs[node.id] = failedPlaceholder;
          step.output = failedPlaceholder;
          if (/已取消/.test(step.error)) { run.cancelled = true; run.steps.push(step); if (options.onStep) options.onStep(step, run); break; }
        }
      } else {
        // 本地装配：上游/本节点产出只放占位符，不冒充生成结果。
        step.output = `${config.PLACEHOLDER_PREFIX}${node.name}${config.PLACEHOLDER_SUFFIX}`;
        run.outputs[node.id] = step.output;
      }

      run.steps.push(step);
      if (options.onStep) options.onStep(step, run);
    }

    run.finishedAt = new Date().toISOString();
    return run;
  }

  function summarize(run) {
    if (!run) return null;
    const done = run.steps.filter((s) => s.prompt).length;
    const ok = run.steps.filter((s) => s.output && !s.error).length;
    const failed = run.steps.filter((s) => s.error).length;
    return {mode: run.mode, total: config.SKILL_NODES.length, steps: run.steps.length, done, ok, failed, brief: run.brief};
  }

  return {buildVars, assembleSkill, libraryFilter, runPipeline, summarize};
});
