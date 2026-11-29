/* 编排单元测试：变量装配、本地占位符不伪造、live 成功/失败/取消、库筛选。 */
'use strict';
const assert = require('../helpers/assert.js');
const suite = require('../helpers/suite.js');
const SWB = require('../helpers/bootstrap.js');
const {store, orchestrator, config} = SWB;

function freshStore() {
  const st = store.createStore({storage: store.memoryStorage()});
  st.load();
  return st;
}

const inputs = {brief: '测试创意', style: '产品科普', ratio: '9:16', duration: 30, sceneCount: 5};

/* 1. 本地装配：产出是显式占位符，不冒充模型结果 */
suite.run(async () => {
  const st = freshStore();
  const run = await orchestrator.runPipeline(st, {mode: 'assemble', inputs});
  assert.strictEqual(run.mode, 'assemble');
  assert.strictEqual(run.steps.length, config.SKILL_NODES.length);
  for (const step of run.steps) {
    if (step.skill) {
      assert.ok(step.prompt.length > 0, '已绑定节点应有装配提示词');
      assert.ok(/产出/.test(step.output), `产出应为占位符：${step.output}`);
      assert.ok(!/^\{|ok|模型回复/i.test(step.output), '装配模式不得伪造模型结果');
    } else {
      assert.ok(step.error, '未绑定节点应记录错误');
    }
  }

  /* 2. 变量装配包含输入参数与上游占位 */
  const vars = orchestrator.buildVars(st.state, 'script');
  assert.strictEqual(vars.brief, '测试创意');
  assert.strictEqual(vars.ratio, '9:16');
  assert.strictEqual(vars.sceneCount, 5);
  assert.ok(/产出/.test(vars.analysis));

  /* 3. 库筛选：节点 + 关键词 */
  const byNode = orchestrator.libraryFilter(st.state.skills, {}, 'script', '');
  assert.ok(byNode.every((s) => s.node === 'script'));
  const byKw = orchestrator.libraryFilter(st.state.skills, {}, '', '反差');
  assert.ok(byKw.length >= 1);

  /* 4. live 模式：通道成功则回写真实产出 */
  const okChannel = {chat: async () => ({content: '结构化结果'})};
  const stLive = freshStore();
  const liveRun = await orchestrator.runPipeline(stLive, {mode: 'live', inputs, channel: okChannel});
  assert.strictEqual(liveRun.mode, 'live');
  const withSkill = liveRun.steps.filter((s) => s.skill);
  assert.ok(withSkill.every((s) => s.output === '结构化结果'));

  /* 5. live 模式：通道失败记录错误与失败占位，不生成假产出 */
  const failChannel = {chat: async () => { throw new Error('接口返回 500'); }};
  const stFail = freshStore();
  const failRun = await orchestrator.runPipeline(stFail, {mode: 'live', inputs, channel: failChannel});
  const failedSteps = failRun.steps.filter((s) => s.skill);
  assert.ok(failedSteps.every((s) => /500/.test(s.error)));
  assert.ok(failedSteps.every((s) => /调用失败/.test(s.output)));

  /* 6. 已取消信号：提前结束循环，不把剩余节点压成取消占位步骤 */
  const ac = new AbortController();
  ac.abort();
  const stCancel = freshStore();
  const cancelRun = await orchestrator.runPipeline(stCancel, {mode: 'live', inputs, channel: okChannel, signal: ac.signal});
  assert.strictEqual(cancelRun.cancelled, true);
  assert.strictEqual(cancelRun.steps.length, 0, '取消后不应再追加剩余节点步骤');

  console.log('通过：编排装配 / live 成功失败 / 取消 / 筛选用例');
});
