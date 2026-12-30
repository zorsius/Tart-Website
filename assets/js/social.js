(function () {
  const TP = window.TP;
  const { esc, escAttr, relativeTime, uid, pick, clamp } = TP.util;
  const { navbar, toast } = TP.ui;

  function currentUser() {
    const rawName = (TP.settings.user.name || '').trim();
    return {
      id: 'user',
      type: 'user',
      name: rawName || '未命名用户',
      forumName: (TP.settings.forumNickname || '').trim() || rawName || '未命名用户',
      avatar: TP.settings.user.avatar || null,
      placeholder: !rawName && !TP.settings.user.avatar,
      bio: TP.settings.user.bio || '还没有写下签名。',
      forumBio: (TP.settings.forumSignature || '').trim() || TP.settings.user.bio || '还没有写下签名。'
    };
  }

  function momentName(person) {
    if (!person) return '已离开的人';
    return person.type === 'contact' ? (person.userRemark || person.name) : person.name;
  }

  function forumName(person) {
    return person?.forumName || person?.name || '未命名用户';
  }

  function findPersonById(id, contacts, netizens) {
    if (id === 'user') return currentUser();
    const netizen = (netizens || []).find(n => n.id === id);
    if (netizen) return { ...netizen, type: 'netizen', forumName: netizen.name, forumBio: netizen.bio || '' };
    const contact = (contacts || []).find(c => c.id === id);
    if (contact) return { ...contact, type: 'contact', forumName: contact.forumNickname || contact.name, forumBio: contact.forumSignature || '' };
    return { id, type: 'unknown', name: '已离开的人', avatar: null };
  }

  function resolvePostAuthor(post, contacts, netizens) {
    if (post.authorType === 'netizen') {
      const person = findPersonById(post.authorId, contacts, netizens);
      return { ...person, type: 'netizen' };
    }
    if (post.authorType === 'contact') {
      const person = findPersonById(post.authorId, contacts, netizens);
      return { ...person, type: 'contact' };
    }
    if (post.authorId === 'user') return currentUser();
    const person = findPersonById(post.authorId, contacts, netizens);
    return { ...person, type: person.type === 'unknown' ? 'contact' : person.type };
  }

  function personTypeLabel(person) {
    if (person.type === 'netizen') return '网友';
    if (person.type === 'user') return '我';
    return '';
  }

  function profileAttrs(person) {
    if (person.type === 'user') return 'data-profile-user="1"';
    if (person.type === 'netizen') return `data-profile-netizen="${escAttr(person.id)}"`;
    return `data-profile-contact="${escAttr(person.id)}"`;
  }

  function showImage(src) {
    TP.ui.modal(`<div class="image-viewer"><img src="${escAttr(src)}" alt="查看大图"><button class="image-viewer-close" data-close-modal>${TP.icon('x', 22)}</button></div>`, { className: 'image-viewer-card', type: 'center' });
  }

  async function pickAvatar() {
    const action = await TP.ui.actionSheet({
      title: '更换头像',
      options: [
        { label: '从相册选择', icon: 'photos', value: 'album' },
        { label: '使用本地图片', icon: 'file', value: 'file' }
      ]
    });
    if (action === 'album') return TP.ui.pickAlbumPhoto();
    if (action === 'file') {
      const files = await TP.files.pickFiles({ accept: 'image/*' });
      if (!files[0]) return null;
      try { return await TP.files.compressImage(files[0], { max: 500, quality: 0.86 }); }
      catch (err) { TP.ui.toast(err.message || '图片处理失败', { type: 'error' }); return null; }
    }
    return null;
  }

  /* ============================================================
     Moments — embedded in Contacts
     ============================================================ */
  function refreshMomentsKeepScroll() {
    const feed = document.querySelector('.moments-feed');
    const scroller = feed?.closest('.screen-scroll, .contacts-scroll') || document.querySelector('.screen-scroll, .contacts-scroll');
    const top = scroller?.scrollTop || 0;
    TP.router.refresh();
    const restore = () => {
      const nextFeed = document.querySelector('.moments-feed');
      const next = nextFeed?.closest('.screen-scroll, .contacts-scroll') || document.querySelector('.screen-scroll, .contacts-scroll');
      if (next) next.scrollTop = top;
    };
    requestAnimationFrame(() => requestAnimationFrame(restore));
    setTimeout(restore, 120);
  }

  let momentsRenderLimit = document.documentElement.classList.contains('low-power') ? 12 : 24;
  const momentsTab = {
    async render(params = {}) {
      const pageLimit = momentsRenderLimit;
      const [contacts, savedCover, totalMoments] = await Promise.all([
        TP.db.all('contacts'), TP.db.getMeta('momentsCover', null), TP.db.count('moments')
      ]);
      const loadedMoments = params.author ? await TP.db.all('moments') : await TP.db.momentsBefore(Number.POSITIVE_INFINITY, pageLimit);
      loadedMoments.sort((a, b) => b.createdAt - a.createdAt);
      const filteredMoments = params.author ? loadedMoments.filter(m => m.authorId === params.author) : loadedMoments;
      const moments = params.author ? filteredMoments.slice(0, pageLimit) : filteredMoments;
      const hasMoreMoments = moments.length < (params.author ? filteredMoments.length : totalMoments);
      const cover = savedCover || TP.art.scene('moments-cover', { type: 'dusk' });
      const filterPerson = params.author ? findPersonById(params.author, contacts, []) : null;
      const user = currentUser();
      const postHTML = (post) => {
        const person = findPersonById(post.authorId, contacts, []);
        const liked = (post.likes || []).includes('user');
        const likeNames = (post.likes || []).map(id => momentName(findPersonById(id, contacts, []))).filter(Boolean);
        return `<article class="moment-card" data-moment-id="${escAttr(post.id)}">
          <div class="moment-main">
            ${TP.ui.avatar(person, 42, 'moment-avatar')}
            <div class="moment-content">
              <div class="moment-author"><button class="moment-author-link" ${person.type === 'contact' ? `data-moment-profile="${escAttr(person.id)}"` : ''}><strong>${esc(momentName(person))}</strong></button>${post.authorId === 'user' ? '<span class="me-chip">我</span>' : ''}</div>
              ${post.text ? `<p class="moment-text">${esc(post.text)}</p>` : ''}
              ${post.images?.length ? `<div class="moment-images count-${Math.min(post.images.length, 9)}">${post.images.map((src, i) => `<button data-view-image="${escAttr(src)}" class="moment-image-btn"><img src="${escAttr(src)}" alt="朋友圈图片 ${i + 1}" loading="lazy"></button>`).join('')}</div>` : ''}
              ${post.meta?.card && post.meta.card.kind !== 'sticker' ? `<div class="moment-card-quote">${TP.icon('cards', 13)} <span>${esc(post.meta.card.front || '')}</span></div>` : ''}
              <div class="moment-meta"><span>${esc(relativeTime(post.createdAt))}</span><button class="moment-more" data-moment-menu="${escAttr(post.id)}">${TP.icon('ellipsis', 17)}</button></div>
              <div class="moment-social">
                <button class="moment-action ${liked ? 'liked' : ''}" data-moment-like="${escAttr(post.id)}">${TP.icon(liked ? 'heart-fill' : 'heart', 15)}<span>${liked ? '取消' : '赞'}</span></button>
                <button class="moment-action" data-moment-comment="${escAttr(post.id)}">${TP.icon('comment', 15)}<span>评论</span></button>
              </div>
              ${likeNames.length ? `<div class="moment-likes">${TP.icon('heart-fill', 13)}<span>${esc(likeNames.join('、'))}</span></div>` : ''}
              ${(post.comments || []).length ? `<div class="moment-comments">${post.comments.map(c => {
                const cp = findPersonById(c.authorId, contacts, []);
                return `<div class="moment-comment"><strong>${esc(momentName(cp))}</strong>${c.replyTo ? `<em class="comment-reply-to"> 回复 ${esc(c.replyTo.name)}</em>` : ''}${c.authorId === 'user' ? '<span class="me-chip">我</span>' : ''}：${esc(c.text)}</div>`;
              }).join('')}</div>` : ''}
            </div>
          </div>
        </article>`;
      };
      return {
        html: `<div class="wx-moments">
          <div class="moments-cover embedded" id="momentsCover" style="background-image:url('${escAttr(cover)}')" title="双击更换封面">
            <div class="moments-cover-shade"></div>
            <div class="moments-cover-user">
              ${TP.ui.avatar(user, 62, 'cover-avatar')}
              <div><strong>${esc(user.name)}</strong><span>${esc(user.bio)}</span></div>
            </div>
            <span class="moments-cover-hint">${TP.icon('camera', 14)} 双击更换封面</span>
          </div>
          ${filterPerson ? `<div class="moments-filter"><span>${TP.ui.avatar(filterPerson, 22)} 只看 ${esc(momentName(filterPerson))} 的朋友圈</span><button id="clearMomentFilter">查看全部</button></div>` : ''}
          <div class="moments-role-row">
            <span>${TP.icon('sparkles', 13)} 这是你和他们之间的共同小世界</span>
            <span class="moments-role-actions"><button id="momentsSettings">${TP.icon('sliders', 13)} 朋友圈设置</button></span>
          </div>
          <div class="moments-feed embedded-feed">
            ${moments.length ? moments.map(postHTML).join('') : TP.ui.emptyState('camera', '这里还很安静', '发一条朋友圈，记录此刻的心情。', `<button class="btn btn-primary btn-sm" id="emptyMomentCompose">发布第一条朋友圈</button>`)}
          </div>
          ${hasMoreMoments ? `<button class="btn btn-secondary btn-block" id="loadMoreMoments">加载更多朋友圈</button>` : ''}
          <p class="moments-foot">— 已经到底了 —</p>
        </div>`
      };
    },
    async mount(root, params = {}, ctx) {
      if (!root) return;
      root.querySelector('#loadMoreMoments')?.addEventListener('click', () => {
        momentsRenderLimit += 24;
        refreshMomentsKeepScroll();
      });
      const contacts = await TP.db.all('contacts');
      root.querySelectorAll('[data-view-image]').forEach(btn => btn.addEventListener('click', () => showImage(btn.dataset.viewImage)));
      root.querySelector('#emptyMomentCompose')?.addEventListener('click', () => momentsTab.openComposer(contacts, () => TP.router.refresh()));
      root.querySelector('#clearMomentFilter')?.addEventListener('click', () => TP.router.go({ name: 'contacts', params: { tab: 'moments' } }, { replace: true }));
      root.querySelector('#momentsSettings')?.addEventListener('click', () => momentsTab.openSettings());
      root.querySelectorAll('[data-moment-profile]').forEach(btn => btn.addEventListener('click', () => TP.router.go({ name: 'momentProfile', params: { id: btn.dataset.momentProfile } })));
      root.querySelectorAll('[data-moment-like]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const moment = await TP.db.get('moments', btn.dataset.momentLike);
          if (!moment) return;
          moment.likes = moment.likes || [];
          if (moment.likes.includes('user')) moment.likes = moment.likes.filter(x => x !== 'user');
          else moment.likes.push('user');
          await TP.db.put('moments', moment);
          refreshMomentsKeepScroll();
        });
      });
      root.querySelectorAll('[data-moment-comment]').forEach(btn => btn.addEventListener('click', () => openMomentComments(btn.dataset.momentComment, contacts)));
      root.querySelectorAll('[data-moment-menu]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const moment = await TP.db.get('moments', btn.dataset.momentMenu);
          if (!moment) return;
          const value = await TP.ui.actionSheet({
            title: '朋友圈',
            options: [
              { label: '评论', icon: 'comment', value: 'comment' },
              { label: moment.authorId === 'user' ? '删除这条朋友圈' : '喜欢这条', icon: moment.authorId === 'user' ? 'trash' : 'heart', value: moment.authorId === 'user' ? 'delete' : 'like', danger: moment.authorId === 'user' }
            ]
          });
          if (value === 'comment') openMomentComments(moment.id, contacts);
          if (value === 'like') {
            moment.likes = moment.likes || [];
            if (!moment.likes.includes('user')) moment.likes.push('user');
            await TP.db.put('moments', moment);
            refreshMomentsKeepScroll();
          }
          if (value === 'delete') {
            const ok = await TP.ui.dialog({ title: '删除这条朋友圈？', message: '删除后不可恢复。', confirmText: '删除', danger: true });
            if (!ok) return;
            await TP.db.remove('moments', moment.id);
            refreshMomentsKeepScroll();
          }
        });
      });
      const coverEl = root.querySelector('#momentsCover');
      coverEl?.addEventListener('dblclick', async () => {
        const action = await TP.ui.actionSheet({
          title: '更换朋友圈封面',
          options: [
            { label: '从相册选择', icon: 'photos', value: 'album' },
            { label: '使用本地图片', icon: 'file', value: 'file' },
            { label: '恢复默认封面', icon: 'refresh', value: 'reset' }
          ]
        });
        if (!action) return;
        if (action === 'album') {
          const url = await TP.ui.pickAlbumPhoto();
          if (url) { await TP.db.setMeta('momentsCover', url); TP.router.refresh(); }
        } else if (action === 'file') {
          const files = await TP.files.pickFiles({ accept: 'image/*' });
          if (!files[0]) return;
          try { await TP.db.setMeta('momentsCover', await TP.files.compressImage(files[0], { max: 1800, quality: 0.85 })); TP.router.refresh(); }
          catch (_) { TP.ui.toast('图片处理失败', { type: 'error' }); }
        } else if (action === 'reset') {
          await TP.db.remove('meta', 'momentsCover');
          TP.router.refresh();
        }
      });
    },
    openComposer(contacts, onSaved) {
      openMomentComposer(contacts, onSaved);
    },
    async openSettings() {
      const chance = clamp(TP.settings.momentsChance ?? 20, 10, 50);
      const intervalMin = clamp(TP.settings.momentsIntervalMin ?? 30, 30, 60);
      const intervalMax = Math.max(intervalMin, clamp(TP.settings.momentsIntervalMax ?? 60, 60, 1440));
      const handle = TP.ui.sheet({
        title: '朋友圈设置',
        subtitle: '角色会按概率自动随机发布，内容只来自字卡库。',
        body: `<div class="form-stack">
          <label class="field"><span>角色发朋友圈概率</span><div class="behavior-range"><div class="behavior-range-top"><span><strong>每次自动检查的发布概率</strong><small>10%–50%</small></span><output id="momentsChanceOut">${chance}%</output></div><input type="range" id="momentsChanceInput" min="10" max="50" step="1" value="${chance}" style="--progress:${((chance - 10) / 40) * 100}%"></div></label>
          <label class="field"><span>最短发布间隔</span><div class="behavior-range"><div class="behavior-range-top"><span><strong>后台 tick 最短间隔</strong><small>30–60 分钟</small></span><output id="momentsMinOut">${intervalMin} 分钟</output></div><input type="range" id="momentsMinInput" min="30" max="60" step="1" value="${intervalMin}" style="--progress:${((intervalMin - 30) / 30) * 100}%"></div></label>
          <label class="field"><span>最长发布间隔</span><div class="behavior-range"><div class="behavior-range-top"><span><strong>后台 tick 最长间隔</strong><small>60–1440 分钟</small></span><output id="momentsMaxOut">${intervalMax} 分钟</output></div><input type="range" id="momentsMaxInput" min="60" max="1440" step="1" value="${intervalMax}" style="--progress:${((intervalMax - 60) / 1380) * 100}%"></div></label>
          <p class="form-hint">${TP.icon('cards', 14)} 关闭网页后不会真的后台运行；下次进入网站时会根据已经过去的时间补发一次。角色只会从字卡库随机抽取，不会调用 AI。</p>
        </div>`,
        footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveMomentsSettings">保存设置</button>`
      });
      const input = handle.card.querySelector('#momentsChanceInput');
      const minInput = handle.card.querySelector('#momentsMinInput');
      const maxInput = handle.card.querySelector('#momentsMaxInput');
      const bindRange = (el, out, unit, min, span) => {
        el.addEventListener('input', () => {
          handle.card.querySelector(out).textContent = `${el.value}${unit}`;
          el.style.setProperty('--progress', `${((Number(el.value) - min) / span) * 100}%`);
        });
      };
      bindRange(input, '#momentsChanceOut', '%', 10, 40);
      bindRange(minInput, '#momentsMinOut', ' 分钟', 30, 30);
      bindRange(maxInput, '#momentsMaxOut', ' 分钟', 60, 1380);
      handle.card.querySelector('#saveMomentsSettings').addEventListener('click', async () => {
        const min = clamp(Number(minInput.value), 30, 60);
        const max = Math.max(min, clamp(Number(maxInput.value), 60, 1440));
        await TP.theme.updateSettings({
          momentsChance: clamp(Number(input.value), 10, 50),
          momentsIntervalMin: min,
          momentsIntervalMax: max
        });
        if (TP.backgroundTicks) await TP.backgroundTicks.reset('moments');
        handle.close();
        TP.ui.toast('朋友圈设置已保存', { type: 'success' });
        TP.router.refresh();
      });
    },
    async generateCharacterMoments() {
      const [contacts, cards] = await Promise.all([TP.db.all('contacts'), TP.db.replyCards(null, document.documentElement.classList.contains('low-power') ? 20 : 40)]);
      if (!contacts.length) return { count: 0, reason: '还没有角色，先去联系人里添加一位吧' };
      if (!cards.length) return { count: 0, reason: '字卡库还是空的，角色没有内容可以发' };
      const chance = clamp(TP.settings.momentsChance ?? 20, 10, 50);
      let count = 0;
      for (const contact of contacts) {
        if (Math.random() * 100 >= chance) continue;
        const textCard = TP.cardlib.pickFrom(cards, contact.id, ['text', 'note']);
        const useSticker = Math.random() < 0.5;
        const stickerCard = useSticker ? TP.cardlib.pickFrom(cards, contact.id, ['sticker']) : null;
        if (!textCard && !stickerCard) continue;
        const text = textCard ? (textCard.kind === 'note' && textCard.back ? `${textCard.front || '备注'}\n${textCard.back}` : TP.cardlib.replyTextOf(textCard)) : '';
        const images = stickerCard?.dataUrl ? [stickerCard.dataUrl] : [];
        if (!text && !images.length) continue;
        await TP.db.put('moments', {
          id: uid('moment'),
          authorId: contact.id,
          authorType: 'contact',
          text,
          images,
          meta: {
            card: textCard ? { id: textCard.id, kind: textCard.kind, front: textCard.front || '', back: textCard.back || '' } : null,
            stickerCard: stickerCard ? { id: stickerCard.id, front: stickerCard.front || '' } : null,
            source: 'card'
          },
          createdAt: Date.now() + count * 5,
          likes: [],
          comments: []
        });
        count++;
      }
      await generateRoleComments(contacts);
      return { count, reason: count ? '' : '这次角色都没有发朋友圈，再试一次吧' };
    }
  };

  async function generateRoleComments(contacts) {
    const [moments, cards] = await Promise.all([TP.db.all('moments'), TP.db.replyCards(null, document.documentElement.classList.contains('low-power') ? 20 : 40)]);
    // Roles only comment on the user's moments. They never comment on another
    // role's moment, and role-to-role friend relationships no longer exist.
    const recent = moments
      .filter(m => m.authorId === 'user' || m.authorType === 'user')
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 12);
    for (const moment of recent) {
      for (const contact of contacts) {
        if (Math.random() * 100 >= 30) continue;
        if ((moment.comments || []).some(c => c.authorId === contact.id)) continue;
        const card = TP.cardlib.pickFrom(cards, contact.id, ['text', 'note']);
        if (!card) continue;
        moment.comments = moment.comments || [];
        moment.comments.push({
          id: uid('mc'),
          authorId: contact.id,
          text: TP.cardlib.replyTextOf(card),
          createdAt: Date.now()
        });
        await TP.db.put('moments', moment);
      }
    }
  }
  TP.momentsTab = momentsTab;

  function openMomentComposer(contacts, onSaved) {
    let images = [];
    const handle = TP.ui.sheet({
      title: '发布朋友圈',
      subtitle: '这一刻，想留下些什么？',
      body: `<div class="form-stack">
        <label class="field"><textarea id="momentText" rows="6" maxlength="800" placeholder="写下此刻的想法……"></textarea></label>
        <div class="compose-images" id="composeImagePreview"></div>
        <div class="compose-image-actions">
          <button class="btn btn-secondary btn-sm" id="momentAddFile">${TP.icon('image', 16)} 添加图片</button>
          <button class="btn btn-secondary btn-sm" id="momentAddAlbum">${TP.icon('photos', 16)} 从相册选择</button>
          <span id="momentImageCount">0 / 9</span>
        </div>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="publishMoment">发布</button>`
    });
    const preview = handle.card.querySelector('#composeImagePreview');
    const count = handle.card.querySelector('#momentImageCount');
    const renderPreview = () => {
      preview.innerHTML = images.map((src, i) => `<div class="compose-image-item"><img src="${escAttr(src)}" alt="预览"><button data-remove-image="${i}">${TP.icon('x', 13)}</button></div>`).join('');
      count.textContent = `${images.length} / 9`;
      preview.querySelectorAll('[data-remove-image]').forEach(btn => btn.addEventListener('click', () => { images.splice(Number(btn.dataset.removeImage), 1); renderPreview(); }));
    };
    handle.card.querySelector('#momentAddFile').addEventListener('click', async () => {
      const files = await TP.files.pickFiles({ accept: 'image/*', multiple: true });
      for (const file of files) {
        if (images.length >= 9) break;
        try { images.push(await TP.files.compressImage(file, { max: 1400, quality: 0.82 })); } catch (_) {}
      }
      renderPreview();
    });
    handle.card.querySelector('#momentAddAlbum').addEventListener('click', async () => {
      if (images.length >= 9) { TP.ui.toast('最多 9 张图片', { type: 'error' }); return; }
      const url = await TP.ui.pickAlbumPhoto();
      if (url) { images.push(url); renderPreview(); }
    });
    handle.card.querySelector('#publishMoment').addEventListener('click', async () => {
      const text = handle.card.querySelector('#momentText').value.trim();
      if (!text && !images.length) { TP.ui.toast('写点什么，或者加一张图片吧', { type: 'error' }); return; }
      await TP.db.put('moments', { id: uid('moment'), authorId: 'user', text, images: images.slice(), createdAt: Date.now(), likes: [], comments: [] });
      handle.close();
      TP.ui.toast('已发布到朋友圈', { type: 'success' });
      if (onSaved) onSaved(); else TP.router.refresh();
    });
  }

  function openMomentComments(momentId, contacts) {
    TP.db.get('moments', momentId).then(moment => {
      if (!moment) return;
      const comments = moment.comments || [];
      const handle = TP.ui.sheet({
        title: '评论',
        body: `<div class="moment-comment-sheet">
          <div class="comment-thread">${comments.length ? comments.map(c => {
            const person = findPersonById(c.authorId, contacts, []);
            return `<div class="comment-line">${TP.ui.avatar(person, 28)}<div><strong>${esc(momentName(person))}</strong>${c.replyTo ? `<em class="comment-reply-to"> 回复 ${esc(c.replyTo.name)}</em>` : ''}<p>${esc(c.text)}</p><small>${esc(relativeTime(c.createdAt))}</small><button class="comment-reply-btn" data-reply-moment="${escAttr(c.id)}">回复</button></div></div>`;
          }).join('') : '<p class="comment-empty">还没有评论，做第一个说话的人吧。</p>'}</div>
          <div class="comment-input-row"><input id="momentCommentInput" maxlength="200" placeholder="说点什么……"><button class="btn btn-primary btn-sm" id="sendMomentComment">发送</button></div>
        </div>`
      });
      let momentReplyTo = null;
      handle.card.querySelectorAll('[data-reply-moment]').forEach(btn => btn.addEventListener('click', () => {
        const comment = comments.find(c => c.id === btn.dataset.replyMoment);
        if (!comment) return;
        const person = findPersonById(comment.authorId, contacts, []);
        momentReplyTo = { name: momentName(person), id: comment.id };
        const input = handle.card.querySelector('#momentCommentInput');
        input.placeholder = `回复 ${momentReplyTo.name}…`;
        input.focus();
      }));
      handle.card.querySelector('#sendMomentComment').addEventListener('click', async () => {
        const text = handle.card.querySelector('#momentCommentInput').value.trim();
        if (!text) return;
        moment.comments = moment.comments || [];
        moment.comments.push({ id: uid('mc'), authorId: 'user', text, replyTo: momentReplyTo, createdAt: Date.now() });
        await TP.db.put('moments', moment);
        handle.close();
        TP.ui.toast('评论已发送', { type: 'success' });
        refreshMomentsKeepScroll();
      });
    });
  }

  /* ============================================================
     Tart Forum — Twitter-style timeline
     ============================================================ */
  function twitterHandle(person) {
    if (person.type === 'user' || person.id === 'user') return '@you';
    const raw = String(person.forumName || person.name || 'tart').replace(/\s+/g, '').slice(0, 20);
    return `@${raw || 'tart'}`;
  }

  function twitterVerified(person) {
    return person.type === 'contact' ? '<span class="tw-verified" title="角色">✓</span>' : '';
  }

  function followedIds() {
    return Array.isArray(TP.settings.forumFollowing) ? TP.settings.forumFollowing : [];
  }

  function isUserFollowing(id) {
    return followedIds().includes(id);
  }

  function followButtonHTML(person, large = false) {
    if (!person || person.type === 'user' || person.type === 'unknown' || !person.id) return '';
    const followed = isUserFollowing(person.id);
    return `<button class="tw-follow-btn ${followed ? 'following' : ''} ${large ? 'large' : ''}" data-follow-person="${escAttr(person.id)}">${followed ? '正在关注' : '关注'}</button>`;
  }

  function aiForumReady() {
    return !!(TP.ai && TP.ai.isConfigured());
  }

  function postLikes(post) {
    return Math.max(Number(post.likes) || 0, Array.isArray(post.likedBy) ? post.likedBy.length : 0);
  }
  function postReposts(post) {
    return Math.max(Number(post.reposts) || 0, Array.isArray(post.repostedBy) ? post.repostedBy.length : 0);
  }
  function postComments(post) {
    return Math.max(Number(post.commentCount) || 0, Array.isArray(post.comments) ? post.comments.length : 0);
  }

  function forumCover(seed) {
    const types = ['city', 'dusk', 'sea', 'night', 'field'];
    let hash = 0;
    for (const ch of String(seed)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    return TP.art.scene(`forum-cover-${seed}`, { type: types[hash % types.length] });
  }

  function forumPersonAttrs(person) {
    if (person.type === 'user') return 'data-profile-user="1"';
    if (person.type === 'netizen') return `data-profile-netizen="${escAttr(person.id)}"`;
    return `data-profile-contact="${escAttr(person.id)}"`;
  }

  function forumPostHTML(post, contacts, netizens, options = {}) {
    const person = resolvePostAuthor(post, contacts, netizens);
    const liked = (Array.isArray(post.likedBy) && post.likedBy.includes('user')) || !!post.liked;
    const bookmarked = Array.isArray(post.bookmarkedBy) && post.bookmarkedBy.includes('user');
    const following = isUserFollowing(person.id);
    const handle = twitterHandle(person);
    return `<article class="tw-post forum-post" data-post-id="${escAttr(post.id)}" data-author-type="${escAttr(person.type)}" data-author-id="${escAttr(person.id)}" data-followed="${following ? '1' : '0'}">
      <button class="tw-avatar-btn" ${forumPersonAttrs(person)} aria-label="打开主页">${TP.ui.avatar(person, 44)}</button>
      <div class="tw-post-main">
        <header class="tw-post-head">
          <div class="tw-name-line">
            <button class="tw-author-name" ${forumPersonAttrs(person)}>${esc(forumName(person))}${twitterVerified(person)}</button>
            <span class="tw-handle">${esc(handle)} · ${esc(relativeTime(post.createdAt))}</span>
            ${!following && person.type !== 'user' ? `<button class="tw-follow-inline" data-follow-person="${escAttr(person.id)}">关注</button>` : ''}
          </div>
          <button class="tw-more" data-forum-menu="${escAttr(post.id)}" aria-label="更多">${TP.icon('ellipsis', 17)}</button>
        </header>
        <div class="tw-body">
          ${post.text ? `<p class="tw-text">${esc(post.text)}</p>` : ''}
          ${post.repostOf ? `<button class="tw-repost-quote" data-open-repost="${escAttr(post.repostOf)}"><span>@${esc(post.repostName || 'Tart论坛')}</span><p>${esc(post.repostText || '')}</p></button>` : ''}
          ${post.images?.length ? `<div class="tw-images count-${Math.min(post.images.length, 4)}">${post.images.map((src, i) => `<button data-forum-image="${escAttr(src)}"><img src="${escAttr(src)}" alt="论坛图片 ${i + 1}" loading="lazy"></button>`).join('')}</div>` : ''}
        </div>
        <footer class="tw-actions">
          <button data-forum-comment="${escAttr(post.id)}" class="tw-action"><span class="tw-action-icon">${TP.icon('comment', 17)}</span><span>${postComments(post)}</span></button>
          <button data-forum-repost="${escAttr(post.id)}" class="tw-action ${Array.isArray(post.repostedBy) && post.repostedBy.includes('user') ? 'active' : ''}"><span class="tw-action-icon">${TP.icon('repeat', 18)}</span><span>${postReposts(post)}</span></button>
          <button data-forum-like="${escAttr(post.id)}" class="tw-action ${liked ? 'liked' : ''}"><span class="tw-action-icon">${TP.icon(liked ? 'heart-fill' : 'heart', 18)}</span><span>${postLikes(post)}</span></button>
          <button data-forum-bookmark="${escAttr(post.id)}" class="tw-action ${bookmarked ? 'bookmarked' : ''}"><span class="tw-action-icon">${TP.icon(bookmarked ? 'bookmark-fill' : 'bookmark', 17)}</span></button>
          <button data-forum-share="${escAttr(post.id)}" class="tw-action tw-share"><span class="tw-action-icon">${TP.icon('share', 16)}</span></button>
        </footer>
      </div>
    </article>`;
  }

  async function updateUserFollow(personId, follow) {
    const set = new Set(followedIds());
    if (follow) set.add(personId); else set.delete(personId);
    await TP.theme.updateSettings({ forumFollowing: Array.from(set) });
  }

  function bindFollowButtons(root) {
    root.querySelectorAll('[data-follow-person]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = btn.dataset.followPerson;
        if (!id || id === 'user') return;
        const next = !isUserFollowing(id);
        await updateUserFollow(id, next);
        TP.ui.toast(next ? '已关注' : '已取消关注', { type: 'success', duration: 1300 });
        TP.router.refresh();
      });
    });
  }

  function openRepostComposer(post, source, onDone) {
    const handle = TP.ui.sheet({
      title: '转发动态',
      subtitle: '可以加上自己的评语，转发后会生成一条新动态。',
      body: `<div class="form-stack">
        <label class="field"><span>转发评语（可选）</span><textarea id="repostComment" rows="4" maxlength="300" placeholder="说点什么……"></textarea></label>
        <div class="tw-repost-quote preview"><span>@${esc(forumName(source))}</span><p>${esc(post.text || '[动态]')}</p></div>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="confirmRepost">转发</button>`
    });
    handle.card.querySelector('#confirmRepost').addEventListener('click', async () => {
      const comment = handle.card.querySelector('#repostComment').value.trim();
      await TP.db.put('weibo', {
        id: uid('wb'), authorType: 'user', authorId: 'user',
        text: comment, images: [],
        repostOf: post.id, repostName: forumName(source), repostHandle: twitterHandle(source),
        repostText: post.text || '', createdAt: Date.now(),
        reposts: 0, commentCount: 0, comments: [], likes: 0,
        likedBy: [], bookmarkedBy: [], repostedBy: [], liked: false
      });
      post.repostedBy = Array.isArray(post.repostedBy) ? post.repostedBy : [];
      if (!post.repostedBy.includes('user')) post.repostedBy.push('user');
      post.reposts = (post.reposts || 0) + 1;
      await TP.db.put('weibo', post);
      handle.close();
      TP.ui.toast('已转发到论坛', { type: 'success' });
      if (onDone) onDone();
    });
  }

  function openForumPostDetail(postId, contacts, netizens) {
    openForumComments(postId, contacts, netizens);
  }

  function bindForumPostActions(root, contacts, netizens) {
    root.querySelectorAll('[data-forum-image]').forEach(btn => btn.addEventListener('click', () => showImage(btn.dataset.forumImage)));
    root.querySelectorAll('[data-forum-like]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const post = await TP.db.get('weibo', btn.dataset.forumLike);
        if (!post) return;
        post.likedBy = Array.isArray(post.likedBy) ? post.likedBy : [];
        const was = post.likedBy.includes('user') || !!post.liked;
        if (was) {
          post.likedBy = post.likedBy.filter(id => id !== 'user');
          post.likes = Math.max(0, (post.likes || 0) - 1);
          post.liked = false;
        } else {
          post.likedBy.push('user');
          post.likes = (post.likes || 0) + 1;
          post.liked = true;
        }
        await TP.db.put('weibo', post);
        TP.router.refresh();
      });
    });
    root.querySelectorAll('[data-forum-bookmark]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const post = await TP.db.get('weibo', btn.dataset.forumBookmark);
        if (!post) return;
        post.bookmarkedBy = Array.isArray(post.bookmarkedBy) ? post.bookmarkedBy : [];
        const saved = post.bookmarkedBy.includes('user');
        if (saved) post.bookmarkedBy = post.bookmarkedBy.filter(id => id !== 'user');
        else post.bookmarkedBy.push('user');
        await TP.db.put('weibo', post);
        TP.ui.toast(saved ? '已取消收藏' : '已收藏这条动态', { type: 'success', duration: 1400 });
        TP.router.refresh();
      });
    });
    root.querySelectorAll('[data-forum-repost]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const post = await TP.db.get('weibo', btn.dataset.forumRepost);
        if (!post) return;
        if (post.repostOf) { TP.ui.toast('转发帖不能再次转发', { duration: 1500 }); return; }
        post.repostedBy = Array.isArray(post.repostedBy) ? post.repostedBy : [];
        if (post.repostedBy.includes('user')) { TP.ui.toast('你已经转发过了', { duration: 1500 }); return; }
        const source = resolvePostAuthor(post, contacts, netizens);
        openRepostComposer(post, source, () => TP.router.refresh());
      });
    });
    root.querySelectorAll('[data-forum-comment]').forEach(btn => btn.addEventListener('click', () => openForumComments(btn.dataset.forumComment, contacts, netizens)));
    root.querySelectorAll('[data-forum-share]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const post = await TP.db.get('weibo', btn.dataset.forumShare);
        if (!post) return;
        const text = post.text || '[动态]';
        if (navigator.share) {
          try { await navigator.share({ title: 'Tart论坛', text }); return; } catch (_) {}
        }
        await TP.files.copyText(text);
        TP.ui.toast('动态内容已复制', { type: 'success' });
      });
    });
    root.querySelectorAll('[data-forum-menu]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const post = await TP.db.get('weibo', btn.dataset.forumMenu);
        if (!post) return;
        const person = resolvePostAuthor(post, contacts, netizens);
        const actions = [{ label: '查看动态详情', icon: 'search', value: 'detail' }, { label: '复制动态', icon: 'copy', value: 'copy' }];
        if (person.type === 'user') actions.push({ label: '删除动态', icon: 'trash', value: 'delete', danger: true });
        const value = await TP.ui.actionSheet({ title: person.name, options: actions });
        if (value === 'detail') openForumComments(post.id, contacts, netizens);
        if (value === 'copy') { await TP.files.copyText(post.text || ''); TP.ui.toast('已复制', { type: 'success' }); }
        if (value === 'delete') {
          const ok = await TP.ui.dialog({ title: '删除这条动态？', message: '删除后不可恢复。', confirmText: '删除', danger: true });
          if (!ok) return;
          await TP.db.remove('weibo', post.id);
          TP.router.refresh();
        }
      });
    });
    root.querySelectorAll('[data-open-repost]').forEach(btn => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openForumPostDetail(btn.dataset.openRepost, contacts, netizens);
    }));
    root.querySelectorAll('[data-profile-contact]').forEach(btn => btn.addEventListener('click', () => TP.router.go({ name: 'forumProfile', params: { id: btn.dataset.profileContact } })));
    root.querySelectorAll('[data-profile-user]').forEach(btn => btn.addEventListener('click', () => TP.router.go({ name: 'forumUserProfile', params: {} })));
    root.querySelectorAll('[data-profile-netizen]').forEach(btn => btn.addEventListener('click', () => TP.router.go({ name: 'forumNetizenProfile', params: { id: btn.dataset.profileNetizen } })));
    bindFollowButtons(root);
  }

  /* ---------------- forum home ---------------- */
  TP.screens.weibo = {
    async render() {
      const [contacts, netizens, posts, cards] = await Promise.all([TP.db.all('contacts'), TP.db.all('netizens'), TP.db.all('weibo'), TP.db.replyCards(null, document.documentElement.classList.contains('low-power') ? 20 : 40)]);
      posts.sort((a, b) => b.createdAt - a.createdAt);
      const user = currentUser();
      const followed = new Set(followedIds());
      const netizenChance = Math.min(20, Math.max(10, Number(TP.settings.forumNetizenChance) || 15));
      const html = `<div class="app-view twitter-view forum-view">
        <header class="tw-topbar">
          <button class="tw-back" aria-label="返回">${TP.icon('chevron-left', 25)}</button>
          <span class="tw-logo">Tart<span>·</span></span>
          <div class="tw-top-actions">
            <button class="tw-icon-btn" id="forumSearchBtn" aria-label="搜索">${TP.icon('search', 19)}</button>
            <button class="tw-icon-btn" id="forumPlusBtn" aria-label="更多">${TP.icon('plus', 21)}</button>
            <button class="tw-user-dot" id="forumUserPage" aria-label="我的主页">${TP.ui.avatar(user, 27)}</button>
          </div>
        </header>
        <div class="tw-layout">
          <aside class="tw-sidebar">
            <button class="tw-side-user" id="forumSideUser">${TP.ui.avatar(user, 40)}<span><strong>${esc(user.forumName)}</strong><small>${esc(twitterHandle(user))}</small></span></button>
            <nav class="tw-side-nav">
              <button class="active" data-tw-nav="discover">${TP.icon('home', 19)} 首页</button>
              <button data-tw-nav="discover">${TP.icon('search', 19)} 发现</button>
              <button data-tw-nav="following">${TP.icon('users', 19)} 关注</button>
              <button id="forumSideProfile">${TP.icon('user', 19)} 个人主页</button>
            </nav>
            <button class="tw-compose-side" id="forumSideCompose">${TP.icon('pen', 17)} 发一条动态</button>
            <div class="tw-side-note">${TP.icon('sparkles', 13)} 角色从字卡库选内容；网友发言概率可在论坛设置中调整。</div>
          </aside>
          <main class="tw-main">
            <div class="tw-main-head">
              <div><h1>首页</h1><p>${posts.length} 条动态</p></div>
            </div>
            <div class="tw-feed-tabs">
              <button class="active" data-forum-tab="discover">发现</button>
              <button data-forum-tab="following">关注</button>
            </div>
            <div class="tw-compose-strip" id="forumComposeStrip"><span>${TP.ui.avatar(user, 36)}</span><div>有什么新鲜事？</div><button>发帖</button></div>
            <div class="tw-search-row" id="forumSearchRow" hidden><div class="contacts-search">${TP.icon('search', 17)}<input id="forumSearchInput" placeholder="搜索动态、人名或字卡" autocomplete="off"></div></div>
            <div class="tw-feed" id="forumFeed">
              ${posts.length ? posts.map(p => forumPostHTML(p, contacts, netizens)).join('') : `<div class="tw-empty">${TP.icon('hash-round', 30)}<h2>论坛还很安静</h2><p>${contacts.length || netizens.length ? '角色与网友会在系统随机触发时发布动态。' : '先在联系人里添加角色，再添加字卡。'}</p><div><button class="btn btn-secondary btn-sm" id="forumEmptyNetizen">添加网友</button></div></div>`}
            </div>
            <div class="tw-empty tw-following-empty" id="forumFollowingEmpty" hidden>${TP.icon('users', 28)}<h2>还没有关注的人</h2><p>关注角色或网友后，这里会出现他们的动态。</p></div>
            <div class="tw-feed-foot">${TP.icon('sparkles', 12)} TART · ${netizens.length} 位网友 · ${contacts.length} 位角色 · ${cards.length} 张字卡</div>
            <div class="settings-bottom-space"></div>
          </main>
        </div>
        <button class="tw-fab" id="forumComposeFab" aria-label="发布动态">${TP.icon('pen', 21)}</button>
      </div>`;
      return { html };
    },
    async mount(root) {
      const contacts = await TP.db.all('contacts');
      const netizens = await TP.db.all('netizens');
      bindForumPostActions(root, contacts, netizens);
      let activeTab = 'discover';
      let query = '';
      const searchRow = root.querySelector('#forumSearchRow');
      const searchInput = root.querySelector('#forumSearchInput');
      const posts = Array.from(root.querySelectorAll('.forum-post'));
      const applyFilters = () => {
        let visible = 0;
        posts.forEach(card => {
          const tabOk = activeTab === 'discover' || card.dataset.followed === '1';
          const queryOk = !query || card.textContent.toLowerCase().includes(query);
          card.hidden = !(tabOk && queryOk);
          if (!card.hidden) visible++;
        });
        const anyFollowing = posts.some(card => card.dataset.followed === '1');
        root.querySelector('#forumFollowingEmpty').hidden = !(activeTab === 'following' && (!anyFollowing || visible === 0));
        if (activeTab !== 'following') root.querySelector('#forumFollowingEmpty').hidden = true;
      };
      const setTab = (tab) => {
        activeTab = tab;
        root.querySelectorAll('[data-forum-tab]').forEach(b => b.classList.toggle('active', b.dataset.forumTab === tab));
        root.querySelectorAll('[data-tw-nav]').forEach(b => b.classList.toggle('active', b.dataset.twNav === tab));
        applyFilters();
      };
      root.querySelectorAll('[data-forum-tab]').forEach(btn => btn.addEventListener('click', () => setTab(btn.dataset.forumTab)));
      root.querySelectorAll('[data-tw-nav]').forEach(btn => btn.addEventListener('click', () => {
        if (btn.dataset.twNav === 'discover') { setTab('discover'); root.querySelector('.tw-main').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
        if (btn.dataset.twNav === 'following') setTab('following');
      }));
      searchInput?.addEventListener('input', () => { query = searchInput.value.trim().toLowerCase(); applyFilters(); });
      root.querySelector('#forumSearchBtn').addEventListener('click', () => {
        searchRow.hidden = !searchRow.hidden;
        if (!searchRow.hidden) searchInput.focus();
        else { searchInput.value = ''; query = ''; applyFilters(); }
      });
      const compose = () => openForumComposer();
      root.querySelector('#forumComposeFab').addEventListener('click', compose);
      root.querySelector('#forumComposeStrip').addEventListener('click', compose);
      root.querySelector('#forumSideCompose')?.addEventListener('click', compose);
      root.querySelector('#forumEmptyNetizen')?.addEventListener('click', () => openNetizenEditor(null, () => TP.router.refresh()));
      root.querySelector('#forumSideUser')?.addEventListener('click', () => TP.router.go({ name: 'forumUserProfile', params: {} }));
      root.querySelector('#forumUserPage').addEventListener('click', () => TP.router.go({ name: 'forumUserProfile', params: {} }));
      root.querySelector('#forumSideProfile')?.addEventListener('click', () => TP.router.go({ name: 'forumUserProfile', params: {} }));
      root.querySelector('#forumPlusBtn').addEventListener('click', async () => {
        const value = await TP.ui.actionSheet({
          title: 'Tart论坛',
          options: [
            { label: '发布动态', icon: 'pen', value: 'compose' },
            { label: '论坛设置', icon: 'gear', value: 'settings', sub: '网友发言概率 10%–20%' },
            { label: '论坛角色', icon: 'user', value: 'roles', sub: '论坛行为设置' },
            { label: '让网友发一条', icon: 'sparkles', value: 'netizen-post', sub: '手动指定一位网友发动态' },
            { label: '添加网友', icon: 'plus', value: 'add-netizen' },
            { label: '管理网友', icon: 'users', value: 'manage-netizens' }
          ]
        });
        if (value === 'compose') compose();
        if (value === 'settings') openForumSettings(() => TP.router.refresh());
        if (value === 'roles') openForumRoleList(contacts, () => TP.router.refresh());
        if (value === 'add-netizen') openNetizenEditor(null, () => TP.router.refresh());
        if (value === 'netizen-post') openNetizenPostPicker(netizens, () => TP.router.refresh());
        if (value === 'manage-netizens') openNetizenManager(() => TP.router.refresh());
      });
    }
  };


  /* ---------------- composer / comments ---------------- */
  function openForumComposer() {
    let images = [];
    const handle = TP.ui.sheet({
      title: '发一条动态',
      subtitle: '此刻的想法，值得被看见。',
      body: `<div class="form-stack">
        <label class="field"><textarea id="forumText" rows="6" maxlength="1000" placeholder="分享新鲜事……"></textarea></label>
        <div class="topic-chips"><button data-topic="#Tart日常#">#Tart日常#</button><button data-topic="#字卡#">#字卡#</button><button data-topic="#今天也要好好生活#">#今天也要好好生活#</button></div>
        <div class="compose-images" id="forumComposePreview"></div>
        <div class="compose-image-actions"><button class="btn btn-secondary btn-sm" id="forumAddImage">${TP.icon('image', 16)} 添加图片</button><span id="forumImageCount">0 / 4</span></div>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="publishForum">发布</button>`
    });
    const textarea = handle.card.querySelector('#forumText');
    const preview = handle.card.querySelector('#forumComposePreview');
    const count = handle.card.querySelector('#forumImageCount');
    const renderPreview = () => {
      preview.innerHTML = images.map((src, i) => `<div class="compose-image-item"><img src="${escAttr(src)}" alt="预览"><button data-remove-forum-image="${i}">${TP.icon('x', 13)}</button></div>`).join('');
      count.textContent = `${images.length} / 4`;
      preview.querySelectorAll('[data-remove-forum-image]').forEach(btn => btn.addEventListener('click', () => { images.splice(Number(btn.dataset.removeForumImage), 1); renderPreview(); }));
    };
    handle.card.querySelectorAll('[data-topic]').forEach(btn => btn.addEventListener('click', () => { textarea.value += (textarea.value ? ' ' : '') + btn.dataset.topic; textarea.focus(); }));
    handle.card.querySelector('#forumAddImage').addEventListener('click', async () => {
      const files = await TP.files.pickFiles({ accept: 'image/*', multiple: true });
      for (const file of files) {
        if (images.length >= 4) break;
        try { images.push(await TP.files.compressImage(file, { max: 1400, quality: 0.82 })); } catch (_) {}
      }
      renderPreview();
    });
    handle.card.querySelector('#publishForum').addEventListener('click', async () => {
      const text = textarea.value.trim();
      if (!text && !images.length) { TP.ui.toast('写点什么再发布吧', { type: 'error' }); return; }
      await TP.db.put('weibo', {
        id: uid('wb'), authorType: 'user', authorId: 'user', text, images: images.slice(),
        createdAt: Date.now(), reposts: 0, commentCount: 0, comments: [],
        likes: 0, likedBy: [], bookmarkedBy: [], repostedBy: [], liked: false
      });
      handle.close();
      TP.ui.toast('动态已发布', { type: 'success' });
      TP.router.refresh();
    });
  }

  function openForumComments(postId, contacts, netizens) {
    TP.db.get('weibo', postId).then(post => {
      if (!post) return;
      const comments = post.comments || [];
      const handle = TP.ui.sheet({
        title: '动态详情',
        body: `<div class="moment-comment-sheet">
          <div class="weibo-post-mini">${esc(post.text || '')}${post.images?.length ? `<div class="tw-images count-${Math.min(post.images.length, 4)}">${post.images.map((src, i) => `<button data-forum-image="${escAttr(src)}"><img src="${escAttr(src)}" alt="论坛图片 ${i + 1}" loading="lazy"></button>`).join('')}</div>` : ''}</div>
          <div class="comment-thread">${comments.length ? comments.map(c => {
            const person = findPersonById(c.authorId, contacts, netizens);
            return `<div class="comment-line">${TP.ui.avatar(person, 28)}<div><strong>${esc(forumName(person))}</strong>${c.replyTo ? `<em class="comment-reply-to"> 回复 ${esc(c.replyTo.name)}</em>` : ''}<p>${esc(c.text)}</p><small>${esc(relativeTime(c.createdAt))}</small><button class="comment-reply-btn" data-reply-forum="${escAttr(c.id)}">回复</button></div></div>`;
          }).join('') : '<p class="comment-empty">还没有评论，来抢沙发吧。</p>'}</div>
          <div class="comment-input-row"><input id="forumCommentInput" maxlength="200" placeholder="说点什么……"><button class="btn btn-primary btn-sm" id="sendForumComment">发送</button></div>
        </div>`
      });
      handle.card.querySelectorAll('[data-forum-image]').forEach(btn => btn.addEventListener('click', () => showImage(btn.dataset.forumImage)));
      let forumReplyTo = null;
      handle.card.querySelectorAll('[data-reply-forum]').forEach(btn => btn.addEventListener('click', () => {
        const comment = comments.find(c => c.id === btn.dataset.replyForum);
        if (!comment) return;
        const person = findPersonById(comment.authorId, contacts, netizens);
        forumReplyTo = { name: forumName(person), id: comment.id };
        const input = handle.card.querySelector('#forumCommentInput');
        input.placeholder = `回复 ${forumReplyTo.name}…`;
        input.focus();
      }));
      handle.card.querySelector('#sendForumComment').addEventListener('click', async () => {
        const text = handle.card.querySelector('#forumCommentInput').value.trim();
        if (!text) return;
        post.comments = post.comments || [];
        post.comments.push({ id: uid('wc'), authorId: 'user', text, replyTo: forumReplyTo, createdAt: Date.now() });
        post.commentCount = post.comments.length;
        await TP.db.put('weibo', post);
        handle.close();
        TP.ui.toast('评论已发送', { type: 'success' });
        TP.router.refresh();
      });
    });
  }

  /* ---------------- netizens ---------------- */
  function openForumSettings(onDone) {
    const current = Math.min(20, Math.max(10, Number(TP.settings.forumNetizenChance) || 15));
    const intervalMin = clamp(TP.settings.forumIntervalMin ?? 30, 30, 60);
    const intervalMax = Math.max(intervalMin, clamp(TP.settings.forumIntervalMax ?? 60, 60, 1440));
    const handle = TP.ui.sheet({
      title: '论坛设置',
      subtitle: '调整网友发言概率与后台自动发布的时间间隔。',
      body: `<div class="form-stack">
        <div class="forum-probability-card">
          <div class="forum-probability-head"><span>网友发言概率</span><strong id="forumNetizenChanceValue">${current}%</strong></div>
          <input type="range" id="forumNetizenChance" min="10" max="20" step="1" value="${current}" aria-label="网友发言概率">
          <div class="forum-probability-scale"><span>10%</span><span>15%</span><span>20%</span></div>
        </div>
        ${[
          ['forumNetizenLikeChance', '网友点赞概率', TP.settings.forumNetizenLikeChance ?? 30],
          ['forumNetizenCommentChance', '网友评论概率', TP.settings.forumNetizenCommentChance ?? 30]
        ].map(([key, label, value]) => `<label class="tw-range-row"><span>${label}</span><input type="range" id="${key}" min="5" max="50" step="1" value="${clamp(Number(value), 5, 50)}"><b>${clamp(Number(value), 5, 50)}%</b></label>`).join('')}
        <label class="field"><span>最短发布间隔</span><div class="behavior-range"><div class="behavior-range-top"><span><strong>后台 tick 最短间隔</strong><small>30–60 分钟</small></span><output id="forumMinOut">${intervalMin} 分钟</output></div><input type="range" id="forumMinInput" min="30" max="60" step="1" value="${intervalMin}" style="--progress:${((intervalMin - 30) / 30) * 100}%"></div></label>
        <label class="field"><span>最长发布间隔</span><div class="behavior-range"><div class="behavior-range-top"><span><strong>后台 tick 最长间隔</strong><small>60–1440 分钟</small></span><output id="forumMaxOut">${intervalMax} 分钟</output></div><input type="range" id="forumMaxInput" min="60" max="1440" step="1" value="${intervalMax}" style="--progress:${((intervalMax - 60) / 1380) * 100}%"></div></label>
        <label class="check-row"><input type="checkbox" id="forumRoleUserOnly" ${TP.settings.roleRepostUserOnly ? 'checked' : ''}><span><strong>角色仅会转发用户所发布的内容</strong><small>开启后，角色不会转发其他角色或网友的动态。</small></span></label>
        <p class="form-hint">${TP.icon('sparkles', 14)} 角色发言概率在各自论坛主页调整。</p>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveForumSettings">保存设置</button>`
    });
    const range = handle.card.querySelector('#forumNetizenChance');
    const output = handle.card.querySelector('#forumNetizenChanceValue');
    range.addEventListener('input', () => { output.textContent = `${range.value}%`; });
    const interactionKeys = ['forumNetizenLikeChance', 'forumNetizenCommentChance'];
    interactionKeys.forEach(key => {
      const el = handle.card.querySelector(`#${key}`);
      if (!el) return;
      const label = el.parentElement.querySelector('b');
      const sync = () => { label.textContent = `${el.value}%`; };
      el.addEventListener('input', sync);
      sync();
    });
    const minInput = handle.card.querySelector('#forumMinInput');
    const maxInput = handle.card.querySelector('#forumMaxInput');
    const bindRange = (el, out, unit, min, span) => {
      el.addEventListener('input', () => {
        handle.card.querySelector(out).textContent = `${el.value}${unit}`;
        el.style.setProperty('--progress', `${((Number(el.value) - min) / span) * 100}%`);
      });
    };
    bindRange(minInput, '#forumMinOut', ' 分钟', 30, 30);
    bindRange(maxInput, '#forumMaxOut', ' 分钟', 60, 1380);
    handle.card.querySelector('#saveForumSettings').addEventListener('click', async () => {
      const min = clamp(Number(minInput.value), 30, 60);
      const max = Math.max(min, clamp(Number(maxInput.value), 60, 1440));
      await TP.theme.updateSettings({
        forumNetizenChance: Number(range.value),
        forumNetizenLikeChance: Number(handle.card.querySelector('#forumNetizenLikeChance').value),
        forumNetizenCommentChance: Number(handle.card.querySelector('#forumNetizenCommentChance').value),
        roleRepostUserOnly: handle.card.querySelector('#forumRoleUserOnly').checked,
        forumIntervalMin: min,
        forumIntervalMax: max
      });
      if (TP.backgroundTicks) await TP.backgroundTicks.reset('forum');
      handle.close();
      TP.ui.toast('论坛设置已保存', { type: 'success' });
      if (onDone) onDone();
    });
  }

  function openNetizenPostPicker(netizens, onDone) {
    if (!netizens.length) { TP.ui.toast('还没有网友，先添加一位', { type: 'error' }); return; }
    TP.ui.actionSheet({
      title: '让哪位网友发一条',
      options: netizens.map(netizen => ({ label: netizen.name, icon: 'user', value: netizen.id }))
    }).then(async (id) => {
      if (!id) return;
      const netizen = netizens.find(n => n.id === id);
      if (!netizen) return;
      if (!TP.ai || !TP.ai.isConfigured()) {
        TP.ui.toast('请先在「设置 → AI 设置」中配置 AI', { type: 'error' });
        return;
      }
      let world = '';
      try { world = await TP.worldbook.buildContext(); } catch (_) {}
      const posts = (await TP.db.all('weibo')).sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
      const recent = posts.map(p => p.text).filter(Boolean).join('\n').slice(0, 1400);
      let text = null;
      try { text = await TP.ai.forumPost(netizen, { world, recent }); } catch (err) { console.warn(err); }
      if (!text) { TP.ui.toast('网友这次没有发出内容，请检查 AI 设置', { type: 'error' }); return; }
      await TP.db.put('weibo', {
        id: uid('wb'), authorType: 'netizen', authorId: netizen.id, text, images: [],
        meta: { source: 'manual-netizen' }, createdAt: Date.now(),
        reposts: 0, commentCount: 0, comments: [], likes: 0,
        likedBy: [], bookmarkedBy: [], repostedBy: [], liked: false
      });
      TP.ui.toast(`${netizen.name} 发了一条动态`, { type: 'success' });
      if (onDone) onDone();
    });
  }

  function openNetizenEditor(netizen, onDone) {
    let avatar = netizen?.avatar || null;
    const handle = TP.ui.sheet({
      title: netizen ? '编辑网友' : '添加网友',
      subtitle: '网友发言概率在论坛设置中调整（10%–20%），每种互动固定 30%；内容与互动由 AI 生成，需要先配置 API 密钥。',
      body: `<div class="form-stack">
        <div class="avatar-editor">
          <button class="avatar-edit-wrap" id="netizenAvatarBtn">${TP.ui.avatar(netizen || { name: '新网友', avatar }, 70)}<span>头像</span></button>
          <div><strong>${netizen ? '编辑网友资料' : '新网友'}</strong><p class="muted">不填写头像时会自动生成一个。</p></div>
        </div>
        <label class="field"><span>网名</span><input id="netizenName" maxlength="20" placeholder="例如：夜里三点" value="${escAttr(netizen?.name || '')}"></label>
        <label class="field"><span>简介 / 说话风格</span><textarea id="netizenBio" rows="4" maxlength="600" placeholder="例如：喜欢在深夜逛论坛，说话很短，偶尔发一点牢骚。">${esc(netizen?.bio || '')}</textarea></label>
        <p class="form-hint">${TP.icon('cloud', 14)} ${aiForumReady() ? 'AI 已配置，网友会参与论坛。' : '尚未填写 API 密钥，网友将保持安静。'}</p>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveNetizen">保存</button>`
    });
    handle.card.querySelector('#netizenAvatarBtn').addEventListener('click', async () => {
      const img = await pickAvatar();
      if (!img) return;
      avatar = img;
      handle.card.querySelector('#netizenAvatarBtn').innerHTML = TP.ui.avatar({ name: handle.card.querySelector('#netizenName').value.trim() || '新网友', avatar }, 70) + '<span>头像</span>';
    });
    handle.card.querySelector('#saveNetizen').addEventListener('click', async () => {
      const name = handle.card.querySelector('#netizenName').value.trim();
      if (!name) { TP.ui.toast('请给网友一个网名', { type: 'error' }); return; }
      const row = {
        id: netizen?.id || uid('netizen'), name,
        bio: handle.card.querySelector('#netizenBio').value.trim(),
        avatar: avatar || TP.art.avatar(name, Math.floor(Math.random() * 8)),
        following: netizen?.following || [],
        createdAt: netizen?.createdAt || Date.now()
      };
      await TP.db.put('netizens', row);
      handle.close();
      TP.ui.toast(netizen ? '网友资料已更新' : '网友已加入论坛', { type: 'success' });
      if (onDone) onDone(); else TP.router.refresh();
    });
  }

  function openForumRoleList(contacts, onDone) {
    const handle = TP.ui.sheet({
      title: '论坛角色',
      subtitle: '点击角色进入主页，调整发言与互动概率（10%–30%）。',
      body: `<div class="form-stack">${contacts.length ? `<div class="netizen-manage-list">${contacts.map(c => `<button class="netizen-manage-row forum-role-manage" data-role-profile="${escAttr(c.id)}">${TP.ui.avatar(c, 40)}<div><strong>${esc(c.name)}</strong><small>发言 ${esc(c.forumChance ?? 20)}% · 互动概率在主页设置</small></div>${TP.icon('chevron-right', 16)}</button>`).join('')}</div>` : '<p class="comment-empty">还没有角色。先去「加好友」添加一位。</p>'}</div>`
    });
    handle.card.querySelectorAll('[data-role-profile]').forEach(btn => btn.addEventListener('click', () => {
      handle.close();
      TP.router.go({ name: 'forumProfile', params: { id: btn.dataset.roleProfile } });
    }));
  }

  function openNetizenManager(onDone) {
    TP.db.all('netizens').then(netizens => {
      const handle = TP.ui.sheet({
        title: '管理网友',
        subtitle: `共 ${netizens.length} 位网友 · 发言 ${TP.settings.forumNetizenChance || 15}% · 每种互动 30% · AI 控制`,
        body: `<div class="form-stack">
          <button class="btn btn-secondary btn-block" id="managerAddNetizen">${TP.icon('plus', 16)} 添加网友</button>
          <div class="netizen-manage-list">${netizens.length ? netizens.map(n => `<div class="netizen-manage-row">${TP.ui.avatar(n, 40)}<div><strong>${esc(n.name)}</strong><small>${esc(n.bio || '还没有简介')}</small></div><button data-netizen-edit="${escAttr(n.id)}">${TP.icon('edit', 16)}</button><button data-netizen-delete="${escAttr(n.id)}">${TP.icon('trash', 16)}</button></div>`).join('') : '<p class="comment-empty">还没有网友，添加一个吧。</p>'}</div>
        </div>`
      });
      handle.card.querySelector('#managerAddNetizen').addEventListener('click', () => { handle.close(); openNetizenEditor(null, onDone); });
      handle.card.querySelectorAll('[data-netizen-delete]').forEach(btn => btn.addEventListener('click', async () => {
        const person = netizens.find(n => n.id === btn.dataset.netizenDelete);
        const ok = await TP.ui.dialog({ title: `删除网友「${person.name}」？`, message: 'TA 在论坛里的动态会保留。', confirmText: '删除', danger: true });
        if (!ok) return;
        await TP.db.remove('netizens', person.id);
        handle.close(); if (onDone) onDone();
      }));
      handle.card.querySelectorAll('[data-netizen-edit]').forEach(btn => btn.addEventListener('click', () => {
        const person = netizens.find(n => n.id === btn.dataset.netizenEdit);
        if (!person) return;
        handle.close(); openNetizenEditor(person, onDone);
      }));
    });
  }

  /* ---------------- generation ---------------- */
  function roleCardPost(contact, card) {
    const openers = [
      `在字卡库里翻到「${card.front}」，忽然想把它留在这里。`,
      `今天被「${card.front}」这两个字绊住了。`,
      `分享一张今天反复看的字卡：「${card.front}」。`,
      `读字卡的时候，第一个想到的是这里。`
    ];
    return `${pick(openers)}\n\n${pick(['想把它记久一点。', '也许你会懂。', '今天的收获。', '先放在这里，慢慢消化。'])}`;
  }

  async function generateForumActivity() {
    const [contacts, netizens, cards, existingPosts] = await Promise.all([TP.db.all('contacts'), TP.db.all('netizens'), TP.db.replyCards(null, document.documentElement.classList.contains('low-power') ? 20 : 40), TP.db.all('weibo')]);
    const recentText = existingPosts.sort((a, b) => b.createdAt - a.createdAt).slice(0, 6).map(p => p.text).filter(Boolean).join('\n').slice(0, 1400);
    let world = '';
    try { world = await TP.worldbook.buildContext(recentText); } catch (_) {}
    const configured = aiForumReady();
    const tasks = [];
    const netizenChance = Math.min(20, Math.max(10, Number(TP.settings.forumNetizenChance) || 15));
    netizens.forEach(netizen => { if (configured && Math.random() * 100 < netizenChance) tasks.push({ kind: 'netizen', person: netizen }); });
    contacts.forEach(contact => {
      const chance = clamp(contact.forumChance ?? 20, 10, 30);
      if (Math.random() * 100 < chance) tasks.push({ kind: 'contact', person: contact });
    });
    if (!tasks.length) {
      return { count: 0, reason: netizens.length && !configured ? '网友发言由 AI 控制，请先在「设置 → AI 设置」中填写 API 密钥' : '这一次大家都没有发言，再刷新试试吧' };
    }
    let count = 0;
    for (const task of tasks.sort(() => Math.random() - 0.5)) {
      if (task.kind === 'contact') {
        const card = TP.cardlib.pickFrom(cards, task.person.id, ['text', 'note', 'pat', 'emoji', 'sticker']);
        if (!card) continue;
        const kind = card.kind;
        let text = '';
        let images = [];
        if (kind === 'text') text = TP.cardlib.replyTextOf(card);
        else if (kind === 'note') text = `${card.front || '一条备注'}${card.back ? `\n${card.back}` : ''}`;
        else if (kind === 'sticker') { text = ''; images = card.dataUrl ? [card.dataUrl] : []; }
        else if (kind === 'emoji') text = card.front || '🫧';
        else text = card.front || '';
        if (!text && !images.length) continue;
        await TP.db.put('weibo', {
          id: uid('wb'), authorType: 'contact', authorId: task.person.id, text, images,
          meta: { source: 'card', cardKind: kind },
          createdAt: Date.now() + count * 10, reposts: 0, commentCount: 0, comments: [],
          likes: 0, likedBy: [], bookmarkedBy: [], repostedBy: [], liked: false
        });
        count++;
      } else {
        if (!configured) continue;
        let text = null;
        try { text = await TP.ai.forumPost(task.person, { world, recent: recentText }); }
        catch (err) { console.warn('Forum AI failed', err); }
        if (!text) continue;
        await TP.db.put('weibo', {
          id: uid('wb'), authorType: 'netizen', authorId: task.person.id, text, images: [],
          meta: { source: 'netizen' }, createdAt: Date.now() + count * 10,
          reposts: 0, commentCount: 0, comments: [], likes: 0,
          likedBy: [], bookmarkedBy: [], repostedBy: [], liked: false
        });
        count++;
      }
    }
    return { count, reason: count ? '' : (netizens.length && !configured ? '网友发言由 AI 控制，请先填写 API 密钥' : '角色没有可用字卡，网友这次也没有开口') };
  }

  function actionChance(person, key, isNetizen) {
    if (isNetizen) return 30;
    const defaults = { forumFollowChance: 15, forumLikeChance: 20, forumCommentChance: 15, forumBookmarkChance: 15, forumRepostChance: 10 };
    return clamp(person[key] ?? defaults[key], 10, 30);
  }

  async function generateForumInteractions() {
    const [contacts, netizens, posts, cards] = await Promise.all([TP.db.all('contacts'), TP.db.all('netizens'), TP.db.all('weibo'), TP.db.replyCards(null, document.documentElement.classList.contains('low-power') ? 20 : 40)]);
    if (!posts.length) return { count: 0, reason: '论坛还没有动态可以互动' };
    const configured = aiForumReady();
    const recent = posts.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 12);
    const touched = new Map();
    const contactMap = new Map(contacts.map(c => [c.id, c]));
    const netizenMap = new Map(netizens.map(n => [n.id, n]));
    let count = 0;
    const people = [
      ...netizens.map(n => ({ id: n.id, type: 'netizen', data: n })),
      ...contacts.map(c => ({ id: c.id, type: 'contact', data: c }))
    ];
    for (const actor of people) {
      if (actor.type === 'netizen' && !configured) continue;
      const candidates = recent.filter(p => p.authorId !== actor.id);
      if (!candidates.length) continue;
      const target = pick(candidates);
      const targetAuthor = resolvePostAuthor(target, contacts, netizens);
      if (!targetAuthor || targetAuthor.id === actor.id) continue;
      let postChanged = false;
      const actorData = actor.data;
      const isNet = actor.type === 'netizen';
      // follow
      const followChance = isNet ? 30 : actionChance(actorData, 'forumFollowChance', false);
      if (Math.random() * 100 < followChance) {
        if (targetAuthor.id && !(actorData.following || []).includes(targetAuthor.id)) {
          actorData.following = [...(actorData.following || []), targetAuthor.id];
          await TP.db.put(isNet ? 'netizens' : 'contacts', actorData);
          count++;
        }
      }
      // like
      const likeChance = isNet ? clamp(Number(TP.settings.forumNetizenLikeChance ?? 30), 5, 50) : actionChance(actorData, 'forumLikeChance', false);
      if (Math.random() * 100 < likeChance) {
        target.likedBy = Array.isArray(target.likedBy) ? target.likedBy : [];
        if (!target.likedBy.includes(actor.id)) { target.likedBy.push(actor.id); target.likes = (target.likes || 0) + 1; postChanged = true; count++; }
      }
      // bookmark（网友仅支持点赞/评论）
      const bookmarkChance = isNet ? 0 : actionChance(actorData, 'forumBookmarkChance', false);
      if (Math.random() * 100 < bookmarkChance) {
        target.bookmarkedBy = Array.isArray(target.bookmarkedBy) ? target.bookmarkedBy : [];
        if (!target.bookmarkedBy.includes(actor.id)) { target.bookmarkedBy.push(actor.id); postChanged = true; count++; }
      }
      // repost（网友不支持转发；角色转发时从字卡库随机取一句评语）
      let repostTarget = target;
      const repostChance = isNet ? 0 : actionChance(actorData, 'forumRepostChance', false);
      if (Math.random() * 100 < repostChance) {
        // The toggle only constrains role reposts, not likes/comments/follows.
        if (actor.type === 'contact' && TP.settings.roleRepostUserOnly) {
          const userPosts = recent.filter(p => p.authorId === 'user' || p.authorType === 'user');
          if (!userPosts.length) {
            repostTarget = null;
          } else {
            repostTarget = userPosts[Math.floor(Math.random() * userPosts.length)];
          }
        }
        if (repostTarget) {
          repostTarget.repostedBy = Array.isArray(repostTarget.repostedBy) ? repostTarget.repostedBy : [];
          if (!repostTarget.repostedBy.includes(actor.id)) {
            repostTarget.repostedBy.push(actor.id); repostTarget.reposts = (repostTarget.reposts || 0) + 1; postChanged = true; count++;
            if (actor.type === 'contact' && !repostTarget.repostOf) {
              const card = TP.cardlib.pickFrom(cards, actor.id, ['text', 'note']);
              const source = resolvePostAuthor(repostTarget, contacts, netizens);
              if (card) {
                await TP.db.put('weibo', {
                  id: uid('wb'), authorType: 'contact', authorId: actor.id,
                  text: TP.cardlib.replyTextOf(card), images: [],
                  repostOf: repostTarget.id, repostName: forumName(source), repostHandle: twitterHandle(source),
                  repostText: repostTarget.text || '', createdAt: Date.now(),
                  reposts: 0, commentCount: 0, comments: [], likes: 0,
                  likedBy: [], bookmarkedBy: [], repostedBy: [], liked: false
                });
              }
            }
          }
        }
      }
      // comment
      const commentChance = isNet ? clamp(Number(TP.settings.forumNetizenCommentChance ?? 30), 5, 50) : actionChance(actorData, 'forumCommentChance', false);
      if (Math.random() * 100 < commentChance) {
        let text = null;
        if (isNet) {
          try { text = await TP.ai.forumComment(actorData, target); } catch (err) { console.warn('Forum comment AI failed', err); }
        } else {
          const card = TP.cardlib.pickFrom(cards, actor.id, ['text', 'note', 'emoji', 'pat']);
          if (card) text = TP.cardlib.contentOf(card);
        }
        if (text && String(text).trim()) {
          target.comments = target.comments || [];
          let replyTo = null;
          if (target.comments.length && Math.random() < 0.45) {
            const comment = pick(target.comments);
            const rp = comment.authorId === 'user' ? currentUser() : (contactMap.get(comment.authorId) || netizenMap.get(comment.authorId));
            if (rp) replyTo = { name: rp.forumNickname || rp.name, id: comment.id };
          }
          target.comments.push({ id: uid('wc'), authorId: actor.id, authorType: actor.type, text: String(text).trim().slice(0, 200), replyTo, createdAt: Date.now() });
          target.commentCount = target.comments.length;
          postChanged = true;
          count++;
        }
      }
      if (postChanged) {
        touched.set(target.id, target);
        if (repostTarget && repostTarget !== target) touched.set(repostTarget.id, repostTarget);
      }
    }
    for (const post of touched.values()) await TP.db.put('weibo', post);
    return { count, reason: count ? '' : (netizens.length && !configured ? '网友互动由 AI 控制，请先在「设置 → AI 设置」中填写 API 密钥' : '这次没有人产生新的互动') };
  }

  TP.forum = { generate: generateForumActivity, interact: generateForumInteractions };

  /* ---------------- profile pages ---------------- */
  function profileTopbar(name, subtitle = '') {
    return `<header class="tw-topbar tw-profile-topbar"><button class="tw-back" aria-label="返回">${TP.icon('chevron-left', 25)}</button><div class="tw-profile-topcopy"><strong>${esc(name)}</strong><small>${esc(subtitle)}</small></div><span class="tw-topbar-spacer"></span></header>`;
  }

  function profileBannerAndAvatar(person, cover) {
    return `<div class="tw-profile-hero">
      <div class="tw-banner" style="background-image:url('${escAttr(cover)}')"></div>
      <div class="tw-profile-avatar-row">
        <button class="tw-profile-avatar" ${person.type === 'contact' ? `id="profileAvatarEdit"` : person.type === 'netizen' ? `id="netizenAvatarEdit"` : 'id="userAvatarEdit"'}>${TP.ui.avatar(person, 94)}<span>${TP.icon('camera', 14)}</span></button>
        <div class="tw-profile-actions" id="twProfileActions"></div>
      </div>
    </div>`;
  }

  function openForumChanceSheet(contact) {
    const cfg = {
      forumChance: clamp(contact.forumChance ?? 20, 10, 30),
      forumFollowChance: clamp(contact.forumFollowChance ?? 15, 10, 30),
      forumLikeChance: clamp(contact.forumLikeChance ?? 20, 10, 30),
      forumCommentChance: clamp(contact.forumCommentChance ?? 15, 10, 30),
      forumBookmarkChance: clamp(contact.forumBookmarkChance ?? 15, 10, 30),
      forumRepostChance: clamp(contact.forumRepostChance ?? 10, 10, 30)
    };
    const rows = [['forumChance', '发布帖子'], ['forumFollowChance', '关注'], ['forumLikeChance', '点赞'], ['forumCommentChance', '评论'], ['forumBookmarkChance', '收藏'], ['forumRepostChance', '转发']];
    const handle = TP.ui.sheet({
      title: `${contact.name} 的论坛行为`,
      subtitle: '角色论坛内容只从字卡库随机发布，不使用 AI。',
      body: `<div class="form-stack">${rows.map(([key, label]) => `<label class="tw-range-row"><span>${label}概率</span><input type="range" id="chance_${key}" min="10" max="30" step="1" value="${cfg[key]}" style="--progress:${((cfg[key] - 10) / 20) * 100}%"><b>${cfg[key]}%</b></label>`).join('')}</div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveForumChanceSheet">保存</button>`
    });
    handle.card.querySelectorAll('.tw-range-row input').forEach(range => {
      const label = range.parentElement.querySelector('b');
      range.addEventListener('input', () => {
        label.textContent = `${range.value}%`;
        range.style.setProperty('--progress', `${((Number(range.value) - 10) / 20) * 100}%`);
      });
    });
    handle.card.querySelector('#saveForumChanceSheet').addEventListener('click', async () => {
      const num = id => Number(handle.card.querySelector(`#chance_${id}`).value);
      contact.forumChance = clamp(num('forumChance'), 10, 30);
      contact.forumFollowChance = clamp(num('forumFollowChance'), 10, 30);
      contact.forumLikeChance = clamp(num('forumLikeChance'), 10, 30);
      contact.forumCommentChance = clamp(num('forumCommentChance'), 10, 30);
      contact.forumBookmarkChance = clamp(num('forumBookmarkChance'), 10, 30);
      contact.forumRepostChance = clamp(num('forumRepostChance'), 10, 30);
      contact.updatedAt = Date.now();
      await TP.db.put('contacts', contact);
      handle.close();
      TP.ui.toast('论坛行为概率已保存', { type: 'success' });
    });
  }

  function openForumUserEditor() {
    const handle = TP.ui.sheet({
      title: '编辑论坛资料',
      subtitle: '只影响 Tart论坛，不会修改聊天和朋友圈资料。',
      body: `<div class="form-stack">
        <label class="field"><span>论坛网名</span><input id="forumUserName" maxlength="20" value="${escAttr(TP.settings.forumNickname || TP.settings.user.name || '')}" placeholder="论坛里显示的名字"></label>
        <label class="field"><span>论坛个性签名</span><textarea id="forumUserBio" rows="3" maxlength="120" placeholder="写一句论坛签名">${esc(TP.settings.forumSignature || '')}</textarea></label>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveForumUser">保存</button>`
    });
    handle.card.querySelector('#saveForumUser').addEventListener('click', async () => {
      await TP.theme.updateSettings({
        forumNickname: handle.card.querySelector('#forumUserName').value.trim(),
        forumSignature: handle.card.querySelector('#forumUserBio').value.trim()
      });
      handle.close();
      TP.ui.toast('论坛资料已更新', { type: 'success' });
      TP.router.refresh();
    });
  }

  function openForumRoleEditor(contact) {
    const handle = TP.ui.sheet({
      title: '编辑角色论坛资料',
      subtitle: '只影响 Tart论坛，不会修改角色档案、聊天或朋友圈。',
      body: `<div class="form-stack">
        <label class="field"><span>论坛网名</span><input id="forumRoleName" maxlength="20" value="${escAttr(contact.forumNickname || contact.name || '')}" placeholder="角色在论坛的名字"></label>
        <label class="field"><span>论坛个性签名</span><textarea id="forumRoleBio" rows="3" maxlength="120" placeholder="角色在论坛的签名">${esc(contact.forumSignature || '')}</textarea></label>
      </div>`,
      footer: `<button class="btn btn-ghost" data-close-modal>取消</button><button class="btn btn-primary" id="saveForumRole">保存</button>`
    });
    handle.card.querySelector('#saveForumRole').addEventListener('click', async () => {
      contact.forumNickname = handle.card.querySelector('#forumRoleName').value.trim();
      contact.forumSignature = handle.card.querySelector('#forumRoleBio').value.trim();
      contact.updatedAt = Date.now();
      await TP.db.put('contacts', contact);
      handle.close();
      TP.ui.toast('角色论坛资料已更新', { type: 'success' });
      TP.router.refresh();
    });
  }

  function twitterProfileStats(posts, person, followingCount) {
    const likes = posts.reduce((sum, p) => sum + postLikes(p), 0);
    return `<div class="tw-profile-stats"><span><b>${posts.length}</b> 帖子</span><span><b>${likes}</b> 喜欢</span><span><b>${followingCount}</b> 正在关注</span></div>`;
  }

  /* character profile */
  TP.screens.forumProfile = {
    async render(params = {}) {
      const [contact, allPosts, allContacts, netizens] = await Promise.all([
        TP.db.get('contacts', params.id), TP.db.all('weibo'), TP.db.all('contacts'), TP.db.all('netizens')
      ]);
      if (!contact) return { html: `<div class="app-view">${TP.ui.navbar('角色主页', { back: true })}<div class="screen-scroll">${TP.ui.emptyState('users', '找不到这个角色')}</div></div>` };
      const posts = allPosts.filter(p => p.authorId === contact.id && (p.authorType === 'contact' || !p.authorType)).sort((a, b) => b.createdAt - a.createdAt);
      const person = { ...contact, type: 'contact' };
      const cover = contact.forumCard || forumCover(contact.id);
      const postChance = clamp(contact.forumChance ?? 20, 10, 30);
      const cfg = {
        forumFollowChance: clamp(contact.forumFollowChance ?? 15, 10, 30),
        forumLikeChance: clamp(contact.forumLikeChance ?? 20, 10, 30),
        forumCommentChance: clamp(contact.forumCommentChance ?? 15, 10, 30),
        forumBookmarkChance: clamp(contact.forumBookmarkChance ?? 15, 10, 30),
        forumRepostChance: clamp(contact.forumRepostChance ?? 10, 10, 30)
      };
      const html = `<div class="app-view twitter-view tw-profile-view">
        ${profileTopbar(contact.forumNickname || contact.name, `${posts.length} 帖子`)}
        <div class="screen-scroll tw-profile-scroll">
          <section class="tw-profile-head">
            ${profileBannerAndAvatar(person, cover)}
            <div class="tw-profile-copy">
              <div class="tw-profile-name"><h1>${esc(contact.forumNickname || contact.name)}</h1>${twitterVerified(person)}</div>
              <p class="tw-profile-handle">${esc(twitterHandle(person))} · ${esc(contact.relation || '角色')}</p>
              <p class="tw-profile-bio">${esc(contact.forumSignature || '还没有写下简介。')}</p>
              <div class="tw-profile-meta">${contact.gender ? `<span>${esc(contact.gender)}</span>` : ''}${contact.age ? `<span>${esc(contact.age)} 岁</span>` : ''}<span>${esc(contact.appearance || '')}</span></div>
              ${twitterProfileStats(posts, person, (contact.following || []).length)}
            </div>
          </section>
          <div class="tw-profile-tabs"><span class="active">帖子</span><span>媒体</span></div>
          <div class="tw-profile-posts">
            ${posts.length ? posts.map(p => forumPostHTML(p, [contact], netizens)).join('') : `<div class="tw-empty">${TP.icon('hash-round', 28)}<h2>TA 还没有发过言</h2><p>角色会按论坛行为概率随机从字卡库选内容发布。</p></div>`}
          </div>
          <div class="tw-profile-foot"></div>
        </div>
      </div>`;
      return { html };
    },
    async mount(root, params) {
      const contact = await TP.db.get('contacts', params.id);
      if (!contact) return;
      const goChat = () => TP.router.go({ name: 'chat', params: { id: contact.id } });
      root.querySelector('#twProfileActions').innerHTML = `${followButtonHTML({ ...contact, type: 'contact' }, true)}<button class="tw-outline-btn" id="profileMsg">私信</button><button class="tw-outline-btn" id="profileCardEdit">更换名片</button><button class="tw-outline-btn" id="profileForumEdit">论坛资料</button><button class="tw-outline-btn" id="profileEditArchive">编辑</button><button class="tw-outline-btn" id="profileForumSettings" aria-label="论坛行为设置">${TP.icon('sliders', 15)}</button>`;
      root.querySelector('#profileMsg')?.addEventListener('click', goChat);
      root.querySelector('#profileCardEdit')?.addEventListener('click', async () => {
        const img = await pickAvatar();
        if (!img) return;
        contact.forumCard = img;
        await TP.db.put('contacts', contact);
        TP.router.refresh();
      });
      root.querySelector('#profileForumEdit')?.addEventListener('click', () => openForumRoleEditor(contact));
      root.querySelector('#profileEditArchive')?.addEventListener('click', () => TP.router.go({ name: 'characters', params: { edit: contact.id } }));
      const editAvatar = async () => {
        const img = await pickAvatar();
        if (!img) return;
        contact.avatar = img; contact.updatedAt = Date.now();
        await TP.db.put('contacts', contact);
        TP.ui.toast('角色头像已更新', { type: 'success' });
        TP.router.refresh();
      };
      root.querySelector('#profileAvatarEdit')?.addEventListener('click', editAvatar);
      root.querySelector('#profileForumSettings')?.addEventListener('click', () => openForumChanceSheet(contact));
      bindForumPostActions(root, [contact], await TP.db.all('netizens'));
    }
  };

  /* netizen profile */
  TP.screens.forumNetizenProfile = {
    async render(params = {}) {
      const [netizen, allPosts, contacts, netizens] = await Promise.all([
        TP.db.get('netizens', params.id), TP.db.all('weibo'), TP.db.all('contacts'), TP.db.all('netizens')
      ]);
      if (!netizen) return { html: `<div class="app-view">${TP.ui.navbar('网友主页', { back: true })}<div class="screen-scroll">${TP.ui.emptyState('users', '找不到这位网友')}</div></div>` };
      const posts = allPosts.filter(p => p.authorId === netizen.id && p.authorType === 'netizen').sort((a, b) => b.createdAt - a.createdAt);
      const person = { ...netizen, type: 'netizen' };
      const cover = netizen.forumCard || forumCover(netizen.id);
      const html = `<div class="app-view twitter-view tw-profile-view">
        ${profileTopbar(netizen.name, `${posts.length} 帖子`)}
        <div class="screen-scroll tw-profile-scroll">
          <section class="tw-profile-head">
            ${profileBannerAndAvatar(person, cover)}
            <div class="tw-profile-copy">
              <div class="tw-profile-name"><h1>${esc(netizen.name)}</h1></div>
              <p class="tw-profile-handle">${esc(twitterHandle(person))} · 网友</p>
              <p class="tw-profile-bio">${esc(netizen.bio || 'TA 还没有写下简介。')}</p>
              <div class="tw-profile-meta"><span>AI 网友</span><span>互动 30%</span><span>发言 ${Math.min(20, Math.max(10, Number(TP.settings.forumNetizenChance) || 15))}%</span></div>
              ${twitterProfileStats(posts, person, (netizen.following || []).length)}
            </div>
          </section>
          <div class="tw-profile-tabs"><span class="active">帖子</span><span>媒体</span></div>
          <div class="tw-profile-posts">
            ${posts.length ? posts.map(p => forumPostHTML(p, contacts, netizens)).join('') : `<div class="tw-empty">${TP.icon('hash-round', 28)}<h2>TA 还没有发言</h2><p>网友的发言与互动都由 AI 生成，记得先在设置里填写 API 密钥。</p></div>`}
          </div>
          <div class="tw-profile-foot"></div>
        </div>
      </div>`;
      return { html };
    },
    async mount(root, params) {
      const netizen = await TP.db.get('netizens', params.id);
      if (!netizen) return;
      root.querySelector('#twProfileActions').innerHTML = `${followButtonHTML({ ...netizen, type: 'netizen' }, true)}<button class="tw-outline-btn" id="netizenCardEdit">更换名片</button><button class="tw-outline-btn" id="netizenEditPage">编辑资料</button>`;
      root.querySelector('#netizenCardEdit')?.addEventListener('click', async () => {
        const img = await pickAvatar();
        if (!img) return;
        netizen.forumCard = img;
        await TP.db.put('netizens', netizen);
        TP.router.refresh();
      });
      root.querySelector('#netizenEditPage')?.addEventListener('click', () => openNetizenEditor(netizen, () => TP.router.refresh()));
      root.querySelector('#netizenAvatarEdit')?.addEventListener('click', async () => {
        const img = await pickAvatar();
        if (!img) return;
        netizen.avatar = img;
        await TP.db.put('netizens', netizen);
        TP.ui.toast('头像已更新', { type: 'success' });
        TP.router.refresh();
      });
      bindForumPostActions(root, await TP.db.all('contacts'), await TP.db.all('netizens'));
    }
  };

  /* user profile */
  TP.screens.forumUserProfile = {
    async render() {
      const [allPosts, contacts, netizens] = await Promise.all([TP.db.all('weibo'), TP.db.all('contacts'), TP.db.all('netizens')]);
      const user = currentUser();
      const posts = allPosts.filter(p => p.authorId === 'user').sort((a, b) => b.createdAt - a.createdAt);
      const saved = allPosts.filter(p => (p.bookmarkedBy || []).includes('user'));
      const cover = TP.settings.forumCard || forumCover(TP.settings.user.name || 'user');
      const html = `<div class="app-view twitter-view tw-profile-view">
        ${profileTopbar('个人主页', `${posts.length} 帖子`)}
        <div class="screen-scroll tw-profile-scroll">
          <section class="tw-profile-head">
            ${profileBannerAndAvatar({ ...user, type: 'user' }, cover)}
            <div class="tw-profile-copy">
              <div class="tw-profile-name"><h1>${esc(user.forumName)}</h1></div>
              <p class="tw-profile-handle">@you · Tart论坛用户</p>
              <p class="tw-profile-bio">${esc(user.forumBio)}</p>
              ${twitterProfileStats(posts, user, followedIds().length)}
            </div>
          </section>
          <div class="tw-profile-tabs"><span class="active" data-user-tab="posts">帖子</span><span data-user-tab="saved">收藏 ${saved.length ? saved.length : ''}</span></div>
          <div class="tw-profile-posts" id="userProfileFeed">${posts.length ? posts.map(p => forumPostHTML(p, contacts, netizens)).join('') : `<div class="tw-empty">${TP.icon('hash-round', 28)}<h2>你还没有发过动态</h2><p>去 Tart论坛写一条吧。</p></div>`}</div>
          <div class="tw-profile-posts" id="userSavedFeed" hidden>${saved.length ? saved.map(p => forumPostHTML(p, contacts, netizens)).join('') : `<div class="tw-empty">${TP.icon('bookmark', 28)}<h2>还没有收藏</h2><p>在动态下方点击书签，就会出现在这里。</p></div>`}</div>
          <div class="tw-profile-foot"></div>
        </div>
      </div>`;
      return { html };
    },
    async mount(root) {
      const contacts = await TP.db.all('contacts');
      const netizens = await TP.db.all('netizens');
      root.querySelectorAll('.tw-profile-tabs [data-user-tab]').forEach(tab => {
        tab.addEventListener('click', () => {
          root.querySelectorAll('.tw-profile-tabs [data-user-tab]').forEach(t => t.classList.toggle('active', t === tab));
          root.querySelector('#userProfileFeed').hidden = tab.dataset.userTab !== 'posts';
          root.querySelector('#userSavedFeed').hidden = tab.dataset.userTab !== 'saved';
        });
      });
      root.querySelector('#twProfileActions').innerHTML = `<button class="tw-outline-btn" id="userComposeBtn">发一条动态</button><button class="tw-outline-btn" id="userCardEdit">更换名片</button><button class="tw-outline-btn" id="editUserProfile">编辑资料</button>`;
      root.querySelector('#userComposeBtn')?.addEventListener('click', () => openForumComposer());
      root.querySelector('#userCardEdit')?.addEventListener('click', async () => {
        const img = await pickAvatar();
        if (!img) return;
        await TP.theme.updateSettings({ forumCard: img });
        TP.router.refresh();
      });
      root.querySelector('#editUserProfile')?.addEventListener('click', () => openForumUserEditor());
      root.querySelector('#userAvatarEdit')?.addEventListener('click', async () => {
        const img = await pickAvatar();
        if (!img) return;
        await TP.theme.updateSettings({ user: { ...TP.settings.user, avatar: img } });
        TP.ui.toast('用户头像已更新', { type: 'success' });
        TP.router.refresh();
      });
      bindForumPostActions(root, contacts, netizens);
    }
  };

  document.addEventListener('click', (e) => {
    const back = e.target.closest('.tw-back');
    if (back) { e.preventDefault(); TP.router.back(); }
  });

  // 旧入口兼容
  TP.screens.momentProfile = {
    async render(params = {}) {
      const contact = await TP.db.get('contacts', params.id);
      if (!contact) return { html: `<div class="app-view">${TP.ui.navbar('朋友圈主页', { back: true })}<div class="screen-scroll">${TP.ui.emptyState('user', '角色已经离开')}</div></div>` };
      const all = (await TP.db.all('moments')).filter(m => m.authorId === contact.id).sort((a, b) => b.createdAt - a.createdAt);
      const cover = contact.momentsCard || TP.art.scene(`moment-profile-${contact.id}`, { type: 'dusk' });
      const html = `<div class="app-view moment-profile-view">
        <header class="tw-topbar"><button class="tw-back js-nav-back" aria-label="返回">${TP.icon('chevron-left', 25)}</button><div class="tw-profile-topcopy"><strong>${esc(contact.userRemark || contact.name)}</strong><small>朋友圈主页</small></div><span class="tw-topbar-spacer"></span></header>
        <div class="screen-scroll">
          <section class="moment-profile-cover" style="background-image:url('${escAttr(cover)}')">
            <div class="moment-profile-shade"></div>
            <div class="moment-profile-person">${TP.ui.avatar(contact, 74)}<div><h1>${esc(contact.userRemark || contact.name)}</h1><p>${esc(contact.relation || '朋友')}</p></div></div>
            <button class="moment-card-edit" id="momentProfileCard">${TP.icon('camera', 14)} 更换名片</button>
          </section>
          <div class="moment-profile-feed">
            ${all.length ? all.map(post => `<article class="moment-card">
              <div class="moment-main">${TP.ui.avatar(contact, 42, 'moment-avatar')}<div class="moment-content">
                <div class="moment-author"><strong>${esc(contact.userRemark || contact.name)}</strong></div>
                ${post.text ? `<p class="moment-text">${esc(post.text)}</p>` : ''}
                ${post.images?.length ? `<div class="moment-images count-${Math.min(post.images.length, 9)}">${post.images.map(src => `<button class="moment-image-btn" data-view-image="${escAttr(src)}"><img src="${escAttr(src)}" alt="朋友圈图片" loading="lazy"></button>`).join('')}</div>` : ''}
                <div class="moment-meta"><span>${esc(relativeTime(post.createdAt))}</span></div>
                ${(post.comments || []).length ? `<div class="moment-comments">${post.comments.map(c => `<div class="moment-comment"><strong>${esc(c.authorId === 'user' ? '我' : (contact.userRemark || contact.name))}</strong>：${esc(c.text)}</div>`).join('')}</div>` : ''}
              </div></div>
            </article>`).join('') : TP.ui.emptyState('camera', '还没有朋友圈', 'TA 还没有在这个小世界里留下内容。')}
          </div>
          <div class="settings-bottom-space"></div>
        </div>
      </div>`;
      return { html };
    },
    async mount(root, params) {
      const contact = await TP.db.get('contacts', params.id);
      if (!contact) return;
      root.querySelector('#momentProfileCard')?.addEventListener('click', async () => {
        const img = await pickAvatar();
        if (!img) return;
        contact.momentsCard = img;
        await TP.db.put('contacts', contact);
        TP.router.refresh();
      });
      root.querySelectorAll('[data-view-image]').forEach(btn => btn.addEventListener('click', () => showImage(btn.dataset.viewImage)));
    }
  };

  TP.screens.moments = {
    async render() {
      return { html: `<div class="app-view">${TP.ui.navbar('朋友圈', { back: true })}<div class="screen-scroll">${TP.ui.emptyState('camera', '朋友圈已移至联系人', '打开「Tart联系人」，点击底部「朋友圈」。', `<button class="btn btn-primary btn-sm js-go-contacts-moments">打开朋友圈</button>`)}</div></div>` };
    },
    async mount(root) {
      root.querySelector('.js-go-contacts-moments')?.addEventListener('click', () => TP.router.go({ name: 'contacts', params: { tab: 'moments' } }, { replace: true }));
    }
  };
})();
