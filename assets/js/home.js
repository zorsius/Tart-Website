(function () {
  const TP = window.TP;
  const { esc, escAttr } = TP.util;

  const DEFAULT_DOCK = ['contacts', 'weibo', 'cards', 'music'];

  function formatISODate(date) {
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function daysTogether(value) {
    const start = value ? new Date(`${value}T00:00:00`) : new Date();
    if (Number.isNaN(start.getTime())) return 1;
    const today = new Date();
    const startMid = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
    const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    return Math.max(1, Math.floor((todayMid - startMid) / 86400000) + 1);
  }

  function appCell(key, index = 0, dock = false) {
    const app = TP.apps[key];
    if (!app || !TP.installed.isInstalled(key)) return '';
    return `<div class="spring-app ${dock ? 'dock-app' : ''}" data-home-key="${key}" style="--app-index:${index}">
      <button class="spring-app-launch" data-open-app="${key}" aria-label="打开${escAttr(app.name)}">
        <span class="spring-icon-wrap">${TP.ui.appIconHTML(app, dock ? 54 : 64)}</span>
        <span class="spring-label">${esc(app.name)}</span>
      </button>
    </div>`;
  }

  function dockAppKeys() {
    const configured = Array.isArray(TP.settings.dockApps) ? TP.settings.dockApps : DEFAULT_DOCK;
    return configured.filter(key => TP.apps[key] && TP.installed.isInstalled(key));
  }

  function gridAppKeys() {
    const dock = new Set(dockAppKeys());
    const installed = Object.keys(TP.apps).filter(key => TP.installed.isInstalled(key) && !dock.has(key));
    const saved = Array.isArray(TP.settings.homeOrder) ? TP.settings.homeOrder : [];
    return [
      ...saved.filter(key => installed.includes(key)),
      ...installed.filter(key => !saved.includes(key))
    ].filter((key, i, arr) => arr.indexOf(key) === i);
  }

  function monthCalendarHTML(viewDate) {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const first = new Date(year, month, 1);
    const start = (first.getDay() + 6) % 7; // Monday first
    const days = new Date(year, month + 1, 0).getDate();
    const today = new Date();
    const isThisMonth = today.getFullYear() === year && today.getMonth() === month;
    const weekLabels = ['一', '二', '三', '四', '五', '六', '日'];
    let cells = '';
    for (let i = 0; i < start; i++) cells += '<span class="cal-empty"></span>';
    for (let d = 1; d <= days; d++) {
      const isToday = isThisMonth && d === today.getDate();
      cells += `<span class="cal-date ${isToday ? 'today' : ''}">${d}</span>`;
    }
    return `<div class="calendar-modal">
      <div class="calendar-modal-head">
        <button data-cal-prev>${TP.icon('chevron-left', 18)}</button>
        <strong>${year} 年 ${month + 1} 月</strong>
        <button data-cal-next>${TP.icon('chevron-right', 18)}</button>
      </div>
      <div class="calendar-weeklabels">${weekLabels.map(w => `<span>${w}</span>`).join('')}</div>
      <div class="calendar-month-grid">${cells}</div>
      <div class="anniversary-block">
        <div class="anniversary-head"><span><strong>纪念日</strong><small>每年同一天提醒</small></span><button id="calendarAddAnniversary">${TP.icon('plus', 14)} 标注</button></div>
        <div class="anniversary-list">${TP.anniversary ? TP.anniversary.upcomingHTML(4) : ''}</div>
      </div>
      <button class="btn btn-secondary btn-block" id="calendarGoCards">${TP.icon('cards', 16)} 去字卡库</button>
    </div>`;
  }

  TP.screens.home = {
    status: 'dark',
    async render() {
      const [messages, letters, contacts, photos, cards] = await Promise.all([
        TP.db.all('messages'),
        TP.db.all('letters'),
        TP.db.all('contacts'),
        TP.db.all('photos'),
        TP.db.all('cards')
      ]);
      const unreadMessages = messages.filter(m => m.sender === 'role' && !m.read).length;
      const unreadLetters = letters.filter(l => l.direction === 'in' && !l.read).length;
      const latestPhoto = photos.sort((a, b) => b.createdAt - a.createdAt)[0];
      const user = TP.settings.user;
      const now = new Date();
      const countdownContact = contacts.find(c => c.id === TP.settings.countdownContactId) || contacts[0] || null;
      const countdownStart = countdownContact?.anniversaryDate || TP.settings.countdownDate || formatISODate(now);
      const countdownDays = daysTogether(countdownStart);
      const photoBg = latestPhoto ? latestPhoto.dataUrl : TP.art.scene('empty-photo-widget', { type: 'sea' });

      const html = `<div class="home-shell">
        <div class="home-scroll">
          <div class="home-content">
            <header class="home-header">
              <div class="home-brand">Tart<span>&</span>Home</div>
            </header>

            <section class="record-stage">
              <button class="record-player tart-glass" id="countdownWidget">
                <span class="vinyl-wrap">
                  <span class="vinyl"><span class="vinyl-groove"></span><span class="vinyl-label"><span class="vinyl-avatars"><span class="vinyl-avatar user">${TP.ui.avatar(user, 34)}</span><span class="vinyl-avatar role">${countdownContact ? TP.ui.avatar(countdownContact, 34) : TP.ui.avatar(user, 34)}</span></span></span></span>
                  <span class="tonearm"></span>
                </span>
                <span class="record-copy">
                  <span class="record-eyebrow">TOGETHER DAYS</span>
                  <strong>在一起的第 <b>${countdownDays}</b> 天</strong>
                  <small>${countdownContact ? esc(countdownContact.name) : '尚未添加角色'} · 从 ${esc(countdownStart.replace(/-/g, '.'))} 开始</small>
                </span>
              </button>
              ${contacts.length ? `<div class="record-contact-switcher">${contacts.map(contact => `<button class="record-contact ${countdownContact && countdownContact.id === contact.id ? 'active' : ''}" data-countdown-contact="${escAttr(contact.id)}" title="${escAttr(contact.name)}">${TP.ui.avatar(contact, 30)}</button>`).join('')}</div>` : ''}
            </section>

            <button class="home-album tart-glass" id="photoWidget" data-open-app="photos" style="--photo-bg:url('${escAttr(photoBg)}')">
              <span class="home-album-art"></span>
              <span class="home-album-copy">
                <span class="record-eyebrow">ALBUM</span>
                <strong>${latestPhoto ? esc(latestPhoto.title || '最近的照片') : '把日子留在相册里'}</strong>
                <small>${latestPhoto ? esc(TP.util.relativeTime(latestPhoto.createdAt)) : '还没有照片'} · 点击打开相册</small>
              </span>
            </button>

            <section class="spring-section" hidden>
              <div class="spring-grid" id="springGrid" hidden></div>
            </section>

            <div class="home-bottom">
              <span>${TP.icon('sparkles', 12)} TART · 你的私人字卡世界</span>
              <div class="home-badges">
                ${unreadMessages ? `<span>${unreadMessages} 条聊天未读</span>` : ''}
                ${unreadLetters ? `<span>${unreadLetters} 封未读来信</span>` : ''}
              </div>
            </div>
          </div>
        </div>
        <button class="home-wheel-btn tart-glass" id="appWheelToggle" aria-label="打开软件选择">${TP.icon('play', 22)}</button>
        <section class="home-dock home-dock-nav tart-glass" id="homeDock" aria-label="底部软件栏">
          <div class="home-dock-grid" id="dockGrid" hidden></div>
          <button class="home-nav-item" data-home-nav="home">${TP.icon('home', 20)}<span>主页</span></button>
          <button class="home-nav-item" data-open-app="cards">${TP.icon('cards', 20)}<span>字卡库</span></button>
          <button class="home-nav-item" data-open-app="music">${TP.icon('music-note', 20)}<span>音乐</span></button>
        </section>
      </div>`;
      return { html, status: 'dark' };
    },
    mount(root, params, ctx) {
      document.querySelectorAll('.drag-ghost').forEach(el => el.remove());
      const shell = root.querySelector('.home-shell');
      const grid = root.querySelector('#springGrid');
      const dock = root.querySelector('#homeDock');
      const dockGrid = root.querySelector('#dockGrid');
      const containers = [grid, dockGrid];
      let editing = false;
      let suppressUntil = 0;
      let appPress = null;
      let desktopPress = null;
      let drag = null;

      function enterEditMode() {
        if (editing) return;
        editing = true;
        suppressUntil = Date.now() + 650;
        shell.classList.add('home-editing');
        dock.classList.add('drag-active');
        if (navigator.vibrate) { try { navigator.vibrate(14); } catch (_) {} }
        if (!shell.querySelector('.home-edit-toolbar')) {
          const bar = document.createElement('div');
          bar.className = 'home-edit-toolbar';
          bar.innerHTML = `<span>${TP.icon('sliders', 14)} 拖入 / 拖出底部栏 · 调整位置 · 点击 − 卸载</span><button id="finishHomeEditing">完成</button>`;
          shell.appendChild(bar);
          bar.querySelector('#finishHomeEditing').addEventListener('click', exitEditMode);
        }
      }
      function exitEditMode() {
        editing = false;
        suppressUntil = Date.now() + 400;
        shell.classList.remove('home-editing');
        dock.classList.remove('drag-active');
        shell.querySelector('.home-edit-toolbar')?.remove();
      }
      function clearAppPress() {
        if (appPress?.timer) clearTimeout(appPress.timer);
        appPress = null;
      }
      function clearDesktopPress() {
        if (desktopPress?.timer) clearTimeout(desktopPress.timer);
        desktopPress = null;
      }
      function startDrag(item, event) {
        if (!item) return;
        if (drag) {
          drag.ghost?.remove();
          drag.item?.classList.remove('drag-origin');
          drag = null;
        }
        const rect = item.getBoundingClientRect();
        const ghost = item.cloneNode(true);
        ghost.classList.add('drag-ghost');
        ghost.style.width = `${rect.width}px`;
        ghost.style.height = `${rect.height}px`;
        ghost.style.left = `${rect.left}px`;
        ghost.style.top = `${rect.top}px`;
        document.body.appendChild(ghost);
        item.classList.add('drag-origin');
        drag = { item, ghost, startX: event.clientX, startY: event.clientY };
        dock.classList.add('drag-active');
      }
      function moveDrag(event) {
        if (!drag) return;
        drag.ghost.style.transform = `translate(${event.clientX - drag.startX}px, ${event.clientY - drag.startY}px)`;
        const hit = document.elementFromPoint(event.clientX, event.clientY);
        if (!hit) return;
        const over = hit.closest('.spring-app');
        if (over && over !== drag.item && containers.some(c => c.contains(over))) {
          const rect = over.getBoundingClientRect();
          const after = event.clientX > rect.left + rect.width / 2;
          const parent = over.parentElement;
          if (after) parent.insertBefore(drag.item, over.nextSibling);
          else parent.insertBefore(drag.item, over);
          return;
        }
        if (hit.closest('#homeDock') && !over) dockGrid.appendChild(drag.item);
        else if (hit.closest('.spring-grid') && !over) grid.appendChild(drag.item);
      }
      function updateDockHint() {
        dock.classList.toggle('is-empty', !dockGrid.querySelector('.spring-app'));
      }
      async function endDrag() {
        if (!drag) return;
        const ghost = drag.ghost;
        const item = drag.item;
        drag = null;
        ghost.remove();
        item.classList.remove('drag-origin');
        dock.classList.remove('drag-active');
        updateDockHint();
        const gridKeys = [...grid.querySelectorAll('.spring-app[data-home-key]')].map(el => el.dataset.homeKey);
        const dockKeys = [...dockGrid.querySelectorAll('.spring-app[data-home-key]')].map(el => el.dataset.homeKey);
        await TP.theme.updateSettings({ homeOrder: gridKeys, dockApps: dockKeys });
      }

      updateDockHint();
      root.querySelectorAll('[data-open-app]').forEach(el => {
        el.addEventListener('click', () => {
          if (editing || Date.now() < suppressUntil) return;
          const key = el.dataset.openApp;
          el.closest('.spring-app')?.classList.add('app-pressed');
          setTimeout(() => TP.launch(key), 80);
        });
      });
      // 软件安装与卸载统一在 App Store 中进行；主屏不再进入编辑模式。

      ctx.onDestroy(() => {
        clearAppPress();
        clearDesktopPress();
        if (drag) { drag.ghost?.remove(); drag.item?.classList.remove('drag-origin'); drag = null; }
        document.querySelectorAll('.app-wheel').forEach(el => el.remove());
      });

      root.querySelector('#countdownWidget').addEventListener('click', () => { if (!editing) TP.router.go({ name: 'calendar', params: {} }); });
      root.querySelectorAll('[data-countdown-contact]').forEach(btn => btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const contact = await TP.db.get('contacts', btn.dataset.countdownContact);
        if (!contact) return;
        const date = contact.anniversaryDate || TP.settings.countdownDate || formatISODate(new Date());
        await TP.theme.updateSettings({ countdownContactId: contact.id, countdownDate: date });
        root.querySelectorAll('[data-countdown-contact]').forEach(item => item.classList.toggle('active', item === btn));
        const roleAvatar = root.querySelector('.vinyl-avatar.role');
        if (roleAvatar) roleAvatar.innerHTML = TP.ui.avatar(contact, 34);
        const dayValue = root.querySelector('.record-copy b');
        if (dayValue) dayValue.textContent = daysTogether(date);
        const copy = root.querySelector('.record-copy small');
        if (copy) copy.textContent = `${contact.name} · 从 ${date.replace(/-/g, '.')} 开始`;
      }));
      const countdownTimer = setInterval(() => {
        const value = root.querySelector('.record-copy b');
        if (value) value.textContent = daysTogether(TP.settings.countdownDate || formatISODate(new Date()));
      }, 60 * 1000);
      ctx.onDestroy(() => clearInterval(countdownTimer));

      function openAppWheel() {
        if (TP.announcement && typeof TP.announcement.dismiss === 'function') TP.announcement.dismiss();
        const exclude = new Set(['cards', 'music']);
        const keys = Object.keys(TP.apps).filter(key => TP.installed.isInstalled(key) && !exclude.has(key));
        if (!keys.length) return;
        const overlay = document.createElement('div');
        overlay.className = 'app-wheel';
        const side = TP.settings.appWheelSide === 'right' ? 'right' : 'left';
        overlay.classList.add(`side-${side}`);
        const sign = side === 'left' ? 1 : -1;
        overlay.innerHTML = `<div class="app-wheel-panel">
          <div class="app-wheel-orbit" id="appWheelOrbit">
            ${keys.map((key, index) => `<button class="app-wheel-item" data-wheel-app="${escAttr(key)}" data-wheel-index="${index}">
              <span class="app-wheel-icon">${TP.ui.appIconHTML(TP.apps[key], 64)}</span>
              <span class="app-wheel-name">${esc(TP.apps[key].name)}</span>
            </button>`).join('')}
          </div>
          <header class="app-wheel-head"><span class="eyebrow">EXPLORE</span><strong>选择一个软件</strong><button class="app-wheel-close" data-wheel-close>${TP.icon('x', 20)}</button></header>
          <footer class="app-wheel-foot"><span class="app-wheel-hint">上下滑动转动转盘 · 点击图标直接进入</span></footer>
        </div>`;
        document.body.appendChild(overlay);
        const orbit = overlay.querySelector('#appWheelOrbit');
        const items = Array.from(overlay.querySelectorAll('[data-wheel-app]'));
        const step = 17 * Math.PI / 180;
        const radius = Math.max(210, Math.min(window.innerWidth - 78, 330));
        let offset = 0;
        let suppressClick = false;
        let drag = null;
        let snapTimer = null;
        let anim = null;
        let pressed = null;
        const launchItem = (item) => {
          if (!item) return;
          const key = item.dataset.wheelApp;
          if (!key) return;
          overlay.remove();
          TP.launch(key);
        };
        const bindItem = (item) => {
          item.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            pressed = item;
          });
          item.addEventListener('click', (e) => {
            e.stopPropagation();
            if (suppressClick) return;
            launchItem(item);
          });
        };
        const layout = () => {
          items.forEach((item, index) => {
            const total = items.length;
            let delta = ((index - offset) % total + total) % total;
            if (delta > total / 2) delta -= total;
            const theta = delta * step;
            const distance = Math.min(1, Math.abs(delta) / (total / 2));
            const scale = 1 - distance * 0.26;
            const blur = distance * 3.2;
            item.style.transform = `rotate(${sign * theta}rad) translateX(${sign * radius}px) rotate(${-sign * theta}rad) scale(${scale})`;
            item.style.opacity = String(Math.max(0.04, 1 - distance * 0.94));
            item.style.filter = `blur(${blur.toFixed(2)}px)`;
            item.style.zIndex = String(20 - Math.round(distance * 12));
          });
        };
        const snap = () => {
          if (anim) cancelAnimationFrame(anim);
          const target = Math.round(offset);
          const tick = () => {
            offset += (target - offset) * 0.18;
            if (Math.abs(target - offset) < 0.005) { offset = target; layout(); anim = null; return; }
            layout();
            anim = requestAnimationFrame(tick);
          };
          tick();
        };
        const scheduleSnap = () => {
          clearTimeout(snapTimer);
          snapTimer = setTimeout(snap, 120);
        };
        layout();
        items.forEach(bindItem);
        orbit.addEventListener('pointerdown', (e) => {
          if (e.target.closest('[data-wheel-app]')) return;
          drag = { y: e.clientY, moved: false };
          try { orbit.setPointerCapture?.(e.pointerId); } catch (_) {}
        });
        orbit.addEventListener('pointermove', (e) => {
          if (!drag) return;
          const dy = e.clientY - drag.y;
          if (!drag.moved && Math.abs(dy) < 6) return;
          drag.moved = true;
          drag.y = e.clientY;
          offset -= dy / 68;
          layout();
        });
        const endDrag = () => {
          pressed = null;
          if (!drag) return;
          const moved = drag.moved;
          drag = null;
          if (moved) {
            suppressClick = true;
            setTimeout(() => { suppressClick = false; }, 120);
            snap();
          }
        };
        orbit.addEventListener('pointerup', endDrag);
        orbit.addEventListener('pointercancel', endDrag);
        orbit.addEventListener('wheel', (e) => {
          e.preventDefault();
          offset += e.deltaY / 120;
          layout();
          scheduleSnap();
        }, { passive: false });
        overlay.addEventListener('pointerup', (e) => {
          if (drag && drag.moved) { endDrag(); return; }
          if (pressed) endDrag();
        });
        overlay.addEventListener('pointercancel', () => { if (drag || pressed) endDrag(); });
        const onKey = (e) => {
          if (e.key === 'Escape') { document.removeEventListener('keydown', onKey); overlay.remove(); }
        };
        document.addEventListener('keydown', onKey);
        overlay.querySelector('[data-wheel-close]').addEventListener('click', () => overlay.remove());
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
      }
      root.querySelector('#appWheelToggle').addEventListener('click', openAppWheel);
      root.querySelectorAll('[data-home-nav="home"]').forEach(btn => btn.addEventListener('click', () => root.querySelector('.home-scroll')?.scrollTo({ top: 0, behavior: 'smooth' })));
    }
  };

  function openCalendar() {
    let view = new Date();
    view.setDate(1);
    const handle = TP.ui.modal(`<div class="calendar-modal-wrap">${monthCalendarHTML(view)}</div>`, { className: 'calendar-modal-card', type: 'center' });
    const render = () => {
      handle.card.innerHTML = `<div class="calendar-modal-wrap">${monthCalendarHTML(view)}</div>`;
      bind();
    };
    function bind() {
      handle.card.querySelector('[data-cal-prev]')?.addEventListener('click', () => { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); render(); });
      handle.card.querySelector('[data-cal-next]')?.addEventListener('click', () => { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); render(); });
      handle.card.querySelector('#calendarGoCards')?.addEventListener('click', () => { handle.close(); setTimeout(() => TP.launch('cards'), 100); });
      handle.card.querySelector('#calendarAddAnniversary')?.addEventListener('click', () => {
        if (!TP.anniversary) return;
        TP.anniversary.openEditor(null, () => render());
      });
      handle.card.querySelectorAll('[data-anniversary-more]').forEach(btn => btn.addEventListener('click', () => {
        if (!TP.anniversary) return;
        const item = TP.anniversary.all().find(a => a.id === btn.dataset.anniversaryMore);
        if (item) TP.anniversary.openEditor(item, () => render());
      }));
    }
    bind();
  }

  function calendarGridHTML(view, selected) {
    const year = view.getFullYear();
    const month = view.getMonth();
    const first = new Date(year, month, 1);
    const start = (first.getDay() + 6) % 7;
    const days = new Date(year, month + 1, 0).getDate();
    const today = formatISODate(new Date());
    let cells = '';
    for (let i = 0; i < start; i++) cells += '<span class="cal-empty"></span>';
    for (let d = 1; d <= days; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells += `<button class="cal-date ${iso === today ? 'today' : ''} ${iso === selected ? 'selected' : ''}" data-cal-pick="${iso}">${d}</button>`;
    }
    return `<div class="calendar-screen-card tart-glass">
      <div class="calendar-modal-head">
        <button data-cal-prev>${TP.icon('chevron-left', 18)}</button>
        <strong>${year} 年 ${month + 1} 月</strong>
        <button data-cal-next>${TP.icon('chevron-right', 18)}</button>
      </div>
      <div class="calendar-weeklabels">${['一','二','三','四','五','六','日'].map(w => `<span>${w}</span>`).join('')}</div>
      <div class="calendar-month-grid">${cells}</div>
    </div>`;
  }

  TP.screens.calendar = {
    async render() {
      const contacts = await TP.db.all('contacts');
      const contact = contacts.find(c => c.id === TP.settings.countdownContactId) || contacts[0] || null;
      const selected = contact?.anniversaryDate || TP.settings.countdownDate || formatISODate(new Date());
      const days = daysTogether(selected);
      const view = new Date(`${selected}T00:00:00`);
      view.setDate(1);
      const html = `<div class="app-view calendar-view">
        ${TP.ui.navbar('日历', { back: true })}
        <div class="screen-scroll calendar-screen">
          <section class="calendar-hero tart-glass">
            <div class="countdown-avatars">
              <span class="countdown-avatar user">${TP.ui.avatar(TP.settings.user, 48)}</span>
              <span class="countdown-heart">${TP.icon('heart-fill', 14)}</span>
              <span class="countdown-avatar role">${contact ? TP.ui.avatar(contact, 48) : `<span class="countdown-avatar-empty">${TP.icon('user', 20)}</span>`}</span>
            </div>
            <span class="eyebrow">TOGETHER DAYS</span>
            <h1>在一起的第 <b>${days}</b> 天</h1>
            <p>从 ${esc(selected.replace(/-/g, '.'))} 开始 · 按现实时间每天自动计算</p>
          </section>
          <section id="calendarScreenBody">${calendarGridHTML(view, selected)}</section>
          <p class="calendar-tip">${TP.icon('calendar', 14)} 点击任意日期，设为「在一起」的第一天。</p>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    mount(root) {
      let view = new Date(`${TP.settings.countdownDate || formatISODate(new Date())}T00:00:00`);
      view.setDate(1);
      const selected = () => TP.settings.countdownDate || formatISODate(new Date());
      const body = root.querySelector('#calendarScreenBody');
      const rerender = () => {
        body.innerHTML = calendarGridHTML(view, selected());
        bind();
      };
      const bind = () => {
        body.querySelector('[data-cal-prev]')?.addEventListener('click', () => { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); rerender(); });
        body.querySelector('[data-cal-next]')?.addEventListener('click', () => { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); rerender(); });
        body.querySelectorAll('[data-cal-pick]').forEach(btn => btn.addEventListener('click', async () => {
          const date = btn.dataset.calPick;
          const contact = TP.settings.countdownContactId ? await TP.db.get('contacts', TP.settings.countdownContactId) : null;
          if (contact) {
            contact.anniversaryDate = date;
            await TP.db.put('contacts', contact);
          }
          await TP.theme.updateSettings({ countdownDate: date });
          TP.router.refresh();
        }));
      };
      bind();
    }
  };
})();
