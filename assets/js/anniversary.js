(function () {
  const TP = window.TP;
  const { esc, uid } = TP.util;

  function all() {
    return Array.isArray(TP.settings?.anniversaries) ? TP.settings.anniversaries.filter(a => a && a.title && a.date) : [];
  }

  function parts(dateValue) {
    const value = String(dateValue || '');
    const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
    const m2 = value.match(/^(\d{2})-(\d{2})$/);
    if (m2) return { year: null, month: Number(m2[1]), day: Number(m2[2]) };
    return null;
  }

  function dateLabel(dateValue) {
    const p = parts(dateValue);
    return p ? `${p.month} 月 ${p.day} 日` : dateValue || '';
  }

  function keyOf(dateValue) {
    const p = parts(dateValue);
    return p ? `${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}` : '';
  }

  function daysUntil(dateValue) {
    const p = parts(dateValue);
    if (!p) return Infinity;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let next = new Date(now.getFullYear(), p.month - 1, p.day);
    if (next < today) next = new Date(now.getFullYear() + 1, p.month - 1, p.day);
    return Math.round((next - today) / 86400000);
  }

  function isToday(dateValue) {
    return keyOf(dateValue) === keyOf(`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`);
  }

  function sorted() {
    return all().slice().sort((a, b) => daysUntil(a.date) - daysUntil(b.date));
  }

  function todayList() {
    return all().filter(a => isToday(a.date));
  }

  async function save(list) {
    await TP.theme.updateSettings({ anniversaries: list.slice() });
  }

  async function openEditor(existing, onSaved) {
    const item = existing || { title: '', date: '', note: '' };
    const handle = TP.ui.sheet({
      title: existing ? '编辑纪念日' : '标注纪念日',
      subtitle: '每年的同一天，进入网站时会收到提醒。',
      body: `<div class="form-stack">
        <label class="field"><span>纪念日名称</span><input id="anniversaryTitle" maxlength="40" placeholder="例如：我们的相遇日" value="${esc(item.title || '')}"></label>
        <label class="field"><span>日期</span><input id="anniversaryDate" type="date" value="${esc(item.date || '')}"></label>
        <label class="field"><span>备注（可选）</span><textarea id="anniversaryNote" rows="3" maxlength="300" placeholder="想在这一天对自己、对 TA 说的话……">${esc(item.note || '')}</textarea></label>
        <p class="form-hint">${TP.icon('calendar', 14)} 纪念日按每年的月 / 日重复提醒，不会修改历史记录。</p>
      </div>`,
      footer: `${existing ? '<button class="btn btn-ghost danger-text" id="deleteAnniversary">删除</button>' : ''}<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveAnniversary">保存</button>`
    });
    const saveBtn = handle.card.querySelector('#saveAnniversary');
    saveBtn.addEventListener('click', async () => {
      const title = handle.card.querySelector('#anniversaryTitle').value.trim();
      const date = handle.card.querySelector('#anniversaryDate').value;
      const note = handle.card.querySelector('#anniversaryNote').value.trim();
      if (!title) { TP.ui.toast('请给纪念日一个名字', { type: 'error' }); return; }
      if (!date || !parts(date)) { TP.ui.toast('请选择日期', { type: 'error' }); return; }
      const list = all();
      if (existing) {
        const row = list.find(a => a.id === existing.id);
        if (row) Object.assign(row, { title, date, note });
      } else {
        list.push({ id: uid('anniv'), title, date, note, createdAt: Date.now() });
      }
      await save(list);
      handle.close();
      TP.ui.toast(existing ? '纪念日已更新' : '纪念日已标注', { type: 'success' });
      if (onSaved) onSaved();
    });
    handle.card.querySelector('#deleteAnniversary')?.addEventListener('click', async () => {
      const ok = await TP.ui.dialog({ title: `删除「${existing.title}」？`, message: '删除后将不再收到这一天的纪念日提醒。', confirmText: '删除', danger: true });
      if (!ok) return;
      await save(all().filter(a => a.id !== existing.id));
      handle.close();
      TP.ui.toast('纪念日已删除', { type: 'success' });
      if (onSaved) onSaved();
    });
  }

  function upcomingHTML(limit = 4) {
    const list = sorted().slice(0, limit);
    if (!list.length) return '<p class="anniversary-empty">还没有标注纪念日。点右上角的「+ 标注」留下一段值得记住的日期。</p>';
    return list.map(item => {
      const days = daysUntil(item.date);
      const today = isToday(item.date);
      return `<button class="anniversary-row" data-anniversary-more="${esc(item.id)}">
        <span class="anniversary-date">${esc(dateLabel(item.date))}</span>
        <span class="anniversary-copy"><strong>${esc(item.title)}</strong>${item.note ? `<small>${esc(item.note)}</small>` : ''}</span>
        <span class="anniversary-count ${today ? 'today' : ''}">${today ? '就是今天' : days === 0 ? '今天' : `还有 ${days} 天`}</span>
      </button>`;
    }).join('');
  }

  function reminderHTML(list) {
    return `<div class="anniversary-reminder">
      <span class="anniversary-reminder-kicker">A DAY TO KEEP</span>
      <h2>今天是纪念日</h2>
      <p class="anniversary-reminder-sub">有些日子，值得被轻轻记住。</p>
      <div class="anniversary-reminder-list">${list.map(item => `<div class="anniversary-reminder-item"><strong>${esc(item.title)}</strong><span>${esc(dateLabel(item.date))}</span>${item.note ? `<p>${esc(item.note)}</p>` : ''}</div>`).join('')}</div>
      <button class="btn btn-primary btn-block" data-anniversary-close>我记住了</button>
    </div>`;
  }

  function todayKey() {
    const d = new Date();
    return `tart_anniv_seen_${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  }

  async function maybeRemind() {
    const list = todayList();
    if (!list.length) return false;
    let seen = false;
    try { seen = localStorage.getItem(todayKey()) === '1'; } catch (_) {}
    if (seen) return false;
    await new Promise(resolve => {
      const handle = TP.ui.modal(reminderHTML(list), {
        className: 'anniversary-reminder-card',
        type: 'center',
        dismissible: false,
        onClose: () => {
          try { localStorage.setItem(todayKey(), '1'); } catch (_) {}
          resolve(true);
        }
      });
      handle.card.querySelector('[data-anniversary-close]').addEventListener('click', () => handle.close());
    });
    return true;
  }

  function openManager(onSaved) {
    const handle = TP.ui.sheet({
      title: '纪念日',
      subtitle: '今天进入网站时会收到提醒。',
      body: `<div class="form-stack">
        <button class="btn btn-primary btn-block" id="addAnniversaryFromManager">${TP.icon('plus', 16)} 标注纪念日</button>
        <div class="anniversary-manager-list">${sorted().length ? sorted().map(item => `<button class="anniversary-manager-row" data-anniversary-edit="${esc(item.id)}"><span>${esc(dateLabel(item.date))}</span><strong>${esc(item.title)}</strong>${TP.icon('chevron-right', 15)}</button>`).join('') : '<p class="anniversary-empty">还没有纪念日。</p>'}</div>
      </div>`
    });
    handle.card.querySelector('#addAnniversaryFromManager').addEventListener('click', () => {
      handle.close();
      openEditor(null, onSaved);
    });
    handle.card.querySelectorAll('[data-anniversary-edit]').forEach(btn => btn.addEventListener('click', () => {
      const item = all().find(a => a.id === btn.dataset.anniversaryEdit);
      if (!item) return;
      handle.close();
      openEditor(item, onSaved);
    }));
  }

  TP.anniversary = {
    all, sorted, todayList, upcomingHTML, isToday, daysUntil, dateLabel,
    save, openEditor, openManager, maybeRemind
  };
})();
