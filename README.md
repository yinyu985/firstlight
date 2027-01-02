<p align="center">
  <img src="public/firstlight-mark.png" width="80" alt="Firstlight">
</p>

<h1 align="center">Firstlight</h1>

<p align="center"><strong>书签只整理一次，在电脑和手机上都能用。</strong></p>

<p align="center">
  在 Chrome 或 Helium 里打开新标签页，直接浏览和搜索书签栏。<br>
  连接 GitHub Gist 后，在 Safari 也能打开这些书签，不必重复导入。
</p>

<p align="center">
  <strong><a href="https://github.com/yinyu985/firstlight/releases/latest">下载</a></strong> ·
  <a href="#安装">安装</a> ·
  <a href="#数据与同步">数据与同步</a> ·
  <a href="https://yinyu985.github.io/firstlight/">网页版</a> ·
  <a href="https://github.com/yinyu985/firstlight/issues">反馈</a>
</p>

<p align="center"><strong>简体中文</strong> / <a href="README.en.md">English</a></p>

<p align="center">
  <a href="docs/images/folders-zh.webp"><img src="docs/images/folders-zh.webp" width="760" alt="在新标签页展开「设计工具」和「配色」，找到 Color Hunt 等书签"></a><br>
  <em>展开「设计工具」→「配色」查找书签。示例用浅色渐变、居中时钟，默认是深色渐变、时钟靠左。</em>
</p>

## 常用场景

- **查找书签**：输入标题、网址或文件夹名，搜索所有层级的书签。没填标题时，Firstlight 会显示域名。
- **键盘操作**：页面获得焦点后，按 `/` 聚焦搜索框，用方向键选择，按回车打开。`Esc` 收起结果或返回上一级文件夹。
- **记笔记**：在新标签页左下角打开笔记面板。扩展会自动保存内容，网页版可以查看和搜索。
- **设为 Safari 主页**：先在扩展里[连接 Gist](#数据与同步)，再用同一个令牌连接[网页版](https://yinyu985.github.io/firstlight/)。在 Mac 上打开「Safari 浏览器 → 设置 → 通用」，把「主页」设为 `https://yinyu985.github.io/firstlight/`。Safari 原有书签不受影响。

## 个性化设置

点击右下角的齿轮，切换纯色、渐变或动态背景，叠加颗粒、等高线等纹理，调整网格行列数，或隐藏时钟和搜索框。语言可选「跟随系统」「中文」或「English」。

|                                             [笔记 · 按修改时间排序](docs/images/notes-zh.webp)                                              |                                         [设置 · 调整渐变和字号](docs/images/settings-zh.webp)                                         |
| :-----------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------: |
| [<img src="docs/images/notes-zh.webp" width="520" alt="笔记面板左侧是按修改时间排列的列表，右侧是京都行程正文">](docs/images/notes-zh.webp) | [<img src="docs/images/settings-zh.webp" width="520" alt="右侧设置面板显示渐变起止色、角度和文字大小">](docs/images/settings-zh.webp) |

## 安装

支持 Chrome 120+ 和 Helium 等兼容 Manifest V3 的 Chromium 浏览器。**本机使用无需 GitHub 账号。**

1. 到[最新发布页](https://github.com/yinyu985/firstlight/releases/latest)下载 `firstlight-extension-*.zip`，解压到长期保留的目录。`firstlight-online-*.zip` 仅供自行部署网页版。
2. 打开 `chrome://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的目录。
3. 新建标签页。首次打开会显示设置，关掉面板即可使用。要添加或整理书签，仍用浏览器自带的书签管理器。

扩展需要书签读写权限来展示和恢复书签栏。存储和定时任务用于本地保存及同步重试；连接 Gist 后，扩展通过 GitHub API 读写快照。

## 数据与同步

在 GitHub [创建令牌](https://github.com/settings/personal-access-tokens/new)，只授予 **Gists 读写权限**（经典令牌只勾选 `gist`）。在扩展的「设置 → 同步」中粘贴并保存。扩展会查找或创建 Secret Gist，在最后一次改动 10 秒后自动上传。

**手机没看到刚才的修改？** 点「设置 → 同步 → 立即刷新」。成功后，网页版会载入最新书签和笔记，并用扩展的显示设置替换本机调整。平时先读缓存，距上次检查满 10 分钟后，再次打开或切回页面才会检查更新。语言随扩展的显示设置一起上传。网页版只读 Gist，切换语言只影响本机。

> **覆盖前先对比。** 扩展里的「上传并覆盖远端」会用本机完整快照覆盖远端；「用远端覆盖本机」会替换本机书签栏、笔记和同步设置，不会逐条合并。
>
> **不要分享令牌或 Gist 链接。** Gist 中只有笔记正文加密，书签、设置和笔记标题仍可直接读取。GitHub 会收到能解密笔记的令牌。只在可信设备上勾选记住令牌；换令牌时在扩展中直接保存新值，不要先清空旧值。

[连接、迁移与恢复指南](https://yinyu985.github.io/firstlight/help.html?lang=zh) · [隐私政策](https://yinyu985.github.io/firstlight/privacy.html?lang=zh)

<a id="本地开发"></a><a id="构建"></a><a id="测试"></a><a id="版本管理"></a><a id="online-部署"></a><a id="维护"></a>

<details>
<summary>开发与自托管</summary>

使用 Node.js 22 和 npm 10。运行 `npm ci` 安装依赖，`npm run dev:online` 启动本地网页版。`npm run check:static` 运行 lint、格式、类型、单元覆盖率和依赖审计，`npm run check:browser` 构建并运行浏览器测试，`npm run check` 依次运行两者。

`npm run build` 生成 `dist/extension` 和 `dist/online`。自行部署时仅通过 HTTPS 发布 `dist/online`，保留各页面的[安全策略](hosting.ts)，尤其是数据书签查看器的独立策略。

[产品规格](SPEC.md) · [更新日志](CHANGELOG.md) · [第三方声明](public/THIRD_PARTY_NOTICES.md)

</details>
