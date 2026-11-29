/* 测试引导：按依赖顺序加载 src 模块，填充 globalThis.SWB。 */
'use strict';

globalThis.SWB = globalThis.SWB || {};
require('../../src/config.js');
require('../../src/format.js');
require('../../src/schema.js');
require('../../src/catalog.js');
require('../../src/store.js');
require('../../src/orchestrator.js');
require('../../src/channel.js');
require('../../src/importer.js');
require('../../src/exporter.js');
require('../../src/views-common.js');
require('../../src/views-feedback.js');
require('../../src/views-pipeline.js');
require('../../src/views-library.js');
require('../../src/views-editor.js');
require('../../src/views-runcontrol.js');
require('../../src/views-run.js');
require('../../src/views.js');
require('../../src/app.js');

module.exports = globalThis.SWB;
