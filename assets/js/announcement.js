(function () {
  const TP = window.TP;
  const VERSION = '2026-12-01-2';

  function contentHTML() {
    return `<article class="announcement-content">
      <span class="announcement-kicker">TART · 使用前请阅读</span>
      <h1>【Tart网站免责声明与使用说明】</h1>
      <p class="announcement-subtitle">感谢您使用【Tart】，请阅读以下内容，开启您和 ta 的精神世界。</p>

      <section>
        <h2>一、关于作者与灵感致谢</h2>
        <p><strong>作者：</strong>本项目由小红书 @Tart 独立开发。Tart 网站任何内容及疑问都在此账号发布，不参与任何圈内纷争问题。</p>
        <p><strong>灵感来源：</strong>制作 Tart 网站的初心源自于小红书 @Yulllp333 老师制作的泡泡信号网站，非常感谢甲鱼老师同意参考网站功能！</p>
        <p><strong>功能参考：</strong>查手机功能 / 角色偷字卡功能均参考了 @泡泡信号。</p>
        <p><strong>设计致谢：</strong>UI 参考了微信 / 推特等优秀产品，在此致谢。</p>
      </section>

      <section>
        <h2>二、纯本地系统与 AI 边界说明</h2>
        <p>Tart 没有后端服务器，也没有账号注册系统。角色、字卡、聊天、朋友圈、论坛、相册、音乐、锁屏与设置都保存在你当前浏览器本地的 IndexedDB 中，不会自动上传到任何 Tart 服务器。清理浏览器站点数据会删除全部内容，请定期使用「设置 → 导入 / 导出备份」自行备份。</p>
        <p>AI 仅用于角色文字气泡的中文翻译、Tart 论坛中网友的发言与评论，以及网友发言时引用的世界书背景。要使用这些 AI 功能，你必须在「设置 → AI 设置」中填写自己的 API 密钥、接口地址与模型。相关请求会由你的浏览器直接发送给你配置的服务商，Tart 不提供、不代理也不存储 API 密钥。</p>
        <p>角色聊天、群聊、角色发送的文字 / 表情包 / 拍一拍 / emoji / 备注、主动消息、角色朋友圈、角色论坛内容与信件回信均只从公用字卡库或该角色的专属字卡库随机抽取，不会调用 AI；不同角色的专属字卡库互不通用。若字卡库里只有系统自带的 emoji 或没有可用的对话素材，角色只会发送「字卡未添加」提示，不会自行生成内容。</p>
      </section>

      <section>
        <h2>三、身心健康提醒</h2>
        <p>这里是一处供你向内安放情绪、自我觉察与温柔休憩的空间。Tart 字卡传讯，仅作心灵陪伴、自我反思的参考，不属于医疗、心理诊疗建议，不可替代正规医生、心理咨询师的专业诊断与治疗。</p>
        <p>始终把自身的身心健康放在第一位。若你正承受持续的情绪内耗、焦虑抑郁、躯体不适，请及时寻求现实里专业人士的帮助，不要仅凭字卡内容做健康、医疗相关的判断与决定。</p>
        <p>愿每一张字卡带给你的是安抚与力量，而不是束缚与执念。请理性看待传讯，好好吃饭、好好休息，照顾好自己的身心。</p>
        <p>本站内容仅供娱乐与心灵疗愈参考，不对使用者的决策与身心健康结果承担相关责任。</p>
      </section>

      <section>
        <h2>四、版权、数据与责任免责</h2>
        <p>本网站无任何后端服务器，无账号注册系统，此网站禁止用于任何商业目的。因用户自身原因导致的责任结果，由用户自行承担。</p>
        <p>你上传或创建的文字、图片、音乐与其他内容，其权利与责任由你自行承担。请勿上传你无权使用的内容。因浏览器清理、设备损坏、误操作或第三方服务故障造成的数据丢失，Tart 无法恢复，请自行备份。</p>
        <p>继续使用本站即表示你已阅读、理解并同意以上说明。若你不同意，请停止使用并关闭本站。</p>
      </section>
    </article>`;
  }

  function shouldShow() {
    const seen = TP.settings && TP.settings.announcementSeen;
    return seen !== VERSION;
  }

  function dismiss() {
    const overlay = document.getElementById('announcementScreen');
    if (!overlay) return false;
    overlay.classList.remove('visible');
    setTimeout(() => overlay.remove(), 260);
    return true;
  }

  function show() {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'announcement-screen';
      overlay.id = 'announcementScreen';
      overlay.innerHTML = `<div class="announcement-backdrop"></div>
        <div class="announcement-card" role="dialog" aria-modal="true" aria-label="Tart网站公告">
          <div class="announcement-scroll">${contentHTML()}</div>
          <div class="announcement-footer">
            <span class="announcement-read-note" id="announcementReadNote">请先阅读公告</span>
            <button class="btn btn-primary announcement-confirm" id="announcementConfirm" disabled>请阅读（10s）</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);
      requestAnimationFrame(() => overlay.classList.add('visible'));
      let left = 10;
      const button = overlay.querySelector('#announcementConfirm');
      const note = overlay.querySelector('#announcementReadNote');
      const tick = setInterval(() => {
        left--;
        if (left > 0) {
          button.textContent = `请阅读（${left}s）`;
          return;
        }
        clearInterval(tick);
        button.disabled = false;
        button.textContent = '我已确认并知晓此公告';
        note.textContent = '阅读完成，可以进入 Tart';
      }, 1000);
      button.addEventListener('click', async () => {
        if (button.disabled) return;
        button.disabled = true;
        button.textContent = '正在进入…';
        clearInterval(tick);
        await TP.theme.updateSettings({ announcementSeen: VERSION });
        overlay.classList.remove('visible');
        setTimeout(() => {
          overlay.remove();
          resolve(true);
        }, 260);
      });
    });
  }

  TP.announcement = { VERSION, contentHTML, shouldShow, show, dismiss };
})();
