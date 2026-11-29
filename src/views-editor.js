/* 技能编辑器子模块：打开编辑弹窗、解析校验并回写技能库。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.viewsEditor = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function createEditor(ctx) {
    const {store, $, actions, render} = ctx;
    const {format, schema} = ctx.deps;

    function openEditor(skill) {
      if (!skill) return;
      store.state.editing = skill;
      $('#editTitle').textContent = '编辑技能 · ' + skill.name;
      $('#editText').value = format.serializeSkill(skill);
      $('#editDialog').showModal();
    }

    function saveEditor() {
      const text = $('#editText').value;
      const parsed = format.parseSkillMd(text, store.state.editing ? store.state.editing.name : '未命名技能');
      parsed.id = store.state.editing.id;
      const check = schema.validateSkill(parsed);
      if (!check.ok) { actions.toast('保存失败：' + check.errors.join('；'), 'error'); return; }
      check.skill.id = store.state.editing.id;
      check.skill.origin = store.state.editing.origin || 'uploaded';
      store.upsertSkill(check.skill);
      store.persist(); $('#editDialog').close(); render.library(); render.pipeline();
      actions.toast('技能已保存');
    }

    return {openEditor, saveEditor};
  }

  return {createEditor};
});
