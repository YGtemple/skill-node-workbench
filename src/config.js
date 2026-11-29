/* 全局配置：节点定义、白名单、默认参数、通道与存储常量。
 * 纯数据，浏览器与 Node 共用（UMD 双出口）。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.config = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const NODES = [
    {id: 'input', name: '一句话创意', desc: '流程起点，只接收一句创意与参数，不绑定技能。'},
    {id: 'analysis', name: '创意分析', desc: '把一句话创意拆成主题、受众、钩子、核心信息与视觉基调，作为后面所有节点的依据。'},
    {id: 'script', name: '剧本脚本', desc: '按分析结果写出镜头级剧本，每场带旁白、字幕与画面描述。'},
    {id: 'artPrompts', name: '美术提示词', desc: '把剧本场景翻译成可投喂生图模型的提示词，统一机位、光线、材质与负向词。'},
    {id: 'assets', name: '美术资产', desc: '把提示词整理成批量生图任务单，支持单张重试、超时与落盘路径。'},
    {id: 'storyboard', name: '拆解分镜', desc: '剧本与美术资产对齐成镜头表：镜号、时长、机位、画面、字幕。'},
    {id: 'shotPrompts', name: '每镜视频提示词', desc: '把每一镜写成可提交的视频提示词，一镜一段，互不引用。'},
    {id: 'pack', name: '视频任务包', desc: '把逐镜提示词与素材路径打包成可交付、可复用的任务包。'},
    {id: 'final', name: '最终成片', desc: '成片验收：时长、字幕、画面、事实表述与 AI 生成声明。'},
  ];

  const NODE_MAP = {};
  NODES.forEach((n) => { NODE_MAP[n.id] = n; });
  const SKILL_NODES = NODES.filter((n) => n.id !== 'input');
  const SKILL_NODE_IDS = SKILL_NODES.map((n) => n.id);

  const ALLOWED_NODES = SKILL_NODE_IDS.concat(['any']);
  const ALLOWED_KINDS = ['text', 'image', 'video', 'pack', 'check'];

  const KNOWN_PLACEHOLDERS = [
    'brief', 'style', 'ratio', 'duration', 'sceneCount',
    'analysis', 'script', 'artPrompts', 'assets', 'storyboard',
    'shotPrompts', 'pack', 'final',
  ];

  const DEFAULT_PARAMS = {style: '工业史诗', ratio: '16:9', duration: 60, sceneCount: 7};
  const STORAGE_KEY = 'skill-node-workbench.v2';
  const APP_VERSION = '2.5.0';
  const PACK_SCHEMA_VERSION = '2.0';

  const CHANNEL = {
    timeoutMs: 30000,
    retries: 2,            // 首次失败后的重试次数（不含首调）
    backoffBaseMs: 600,
    temperature: 0.7,      // 固定采样温度；当前版本未在界面暴露，见 README
    maxTokens: null,
    maxResponseBytes: 5 * 1024 * 1024, // 通道响应体上限 5MB，超出即拒绝，不整体进内存
  };

  const ZIP = {
    maxEntries: 500,       // 条目数上限，防止畸形包撑爆解析
    maxUncompressedBytes: 20 * 1024 * 1024, // 单条目解压后上限 20MB
  };

  const PLACEHOLDER_PREFIX = '［';
  const PLACEHOLDER_SUFFIX = '产出］';

  return {
    NODES, NODE_MAP, SKILL_NODES, SKILL_NODE_IDS,
    ALLOWED_NODES, ALLOWED_KINDS, KNOWN_PLACEHOLDERS,
    DEFAULT_PARAMS, STORAGE_KEY, APP_VERSION, PACK_SCHEMA_VERSION,
    CHANNEL, ZIP, PLACEHOLDER_PREFIX, PLACEHOLDER_SUFFIX,
  };
});
