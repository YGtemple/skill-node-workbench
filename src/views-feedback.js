/* 反馈与交互原语：提示条、确认弹窗、剪贴板（含降级）、文本下载。
 * 不承载业务规则；通过 ctx 读取文档/导航与共享状态。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.viewsFeedback = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function createFeedback(ctx) {
    const {doc, nav, $, state, actions} = ctx;

    function toast(msg, kind) {
      const el = $('#toast');
      if (!el) return;
      el.textContent = msg;
      el.dataset.kind = kind || 'info';
      el.classList.remove('hidden');
      clearTimeout(state.toastTimer);
      state.toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
    }

    function askConfirm(text, okText) {
      return new Promise((resolve) => {
        const dlg = $('#confirmDialog');
        $('#confirmText').textContent = text;
        $('#confirmYes').textContent = okText || '确定';
        const finish = (v) => {
          $('#confirmYes').onclick = null;
          $('#confirmNo').onclick = null;
          dlg.oncancel = null;
          if (dlg.open) dlg.close();
          resolve(v);
        };
        $('#confirmYes').onclick = () => finish(true);
        $('#confirmNo').onclick = () => finish(false);
        dlg.oncancel = (e) => { e.preventDefault(); finish(false); };
        dlg.showModal();
      });
    }

    function fallbackCopy(text, done) {
      const ta = doc.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      doc.body.appendChild(ta); ta.select();
      try { doc.execCommand('copy'); } catch { toast('复制失败，请手动选择文本'); }
      ta.remove(); done();
    }

    function copyText(text, okMsg) {
      const done = () => toast(okMsg || '已复制');
      if (nav && nav.clipboard && nav.clipboard.writeText) {
        nav.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
      } else fallbackCopy(text, done);
    }

    function downloadText(text, filename, mime) {
      const blob = new Blob([text], {type: mime || 'text/plain;charset=utf-8'});
      const a = doc.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      doc.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1200);
    }

    Object.assign(actions, {toast, askConfirm, copyText, downloadText});
    return {toast, askConfirm, copyText, fallbackCopy, downloadText};
  }

  return {createFeedback};
});
