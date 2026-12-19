# 荔园圈 · 校园生活圈

> 《基于Web的编程》大作业 · 题目一「校园生活交友平台」｜ 5 人小组协作项目
> **HTML5 + CSS3 + 原生 JavaScript（ES Module）+ Vite 工程化**，无后端、无数据库服务，业务数据持久化在浏览器 `IndexedDB`（不可用时自动回退 `localStorage`）。

![status](https://img.shields.io/badge/status-v2%20%E5%B7%A5%E7%A8%8B%E5%8C%96%E5%9F%BA%E5%BA%A7-1f7a5c)
![stack](https://img.shields.io/badge/stack-HTML5%20%2B%20CSS3%20%2B%20ES%20Module%20%2B%20Vite-e0483e)
![license](https://img.shields.io/badge/use-course--project-b87a14)

---

## 1. 项目简介

**荔园圈**是一个面向大学生的校园生活分享与交友平台：用户可以注册登录、发布多图图文动态、参与话题、点赞 / 收藏 / 转发 / 评论，关注感兴趣的同学并浏览「关注动态」，在个人主页查看历史动态与相册，管理员可以管理用户与动态。

- **视觉体系**：沿用软件工程课程项目「拾影」v3.0 的双主题设计（浅色 Porcelain Sunlight / 深色 Obsidian Studio），令牌前缀 `--cl-`，代码为原生重写。
- **工程形态**：`npm + Vite + ES Module` 多页面工程；按 5 人职责垂直划分 `src/modules/`，每人拥有自己的数据逻辑、页面逻辑与样式。
- **不做的事**：不做真实后端、不接外部数据库服务、不做音视频上传（题目只要求图文动态，图片支持本地上传与链接两种来源）。

**在线预览（GitHub Pages）**：<https://gaolongqing.github.io/campus-life/>（`main` 更新后由 GitHub Actions 自动构建部署）

---

## 2. 当前进度

| 阶段 | 状态 | 说明 |
|---|---|---|
| **P0 骨架 v0.1** | ✅ 已完成（2026-12-16） | GitHub 仓库 + 公共层 + 种子数据 + 可运行的首页信息流 + 9 个空页面骨架 + 文档 + CI |
| **v2 工程化基座** | ✅ 已完成（2026-12-17） | npm + Vite + ES Module、5 个垂直模块目录、IndexedDB 存储适配器、单元测试、ESLint、Pages 工作流 |
| P1 核心功能 v0.5 | ⬜ 12/21–12/27 | B 用户系统、C 发布与详情、D 个人主页与社交、E 发现页与后台，A 联调 |
| P2 可选功能与打磨 v1.0 | ⬜ 12/28–1/3 | 可选功能全部实现、响应式与异常态走查 |
| P3 验收与报告 v1.1 | ⬜ 1/4–1/8 | 集成回归、报告与截图、答辩准备 |

v2 基座已具备：

- **工程化脚本**：`npm run dev`（本地开发）、`npm run build`（多页面生产构建）、`npm run preview`（本地预览构建产物）、`npm run lint`（ESLint 9）、`npm run check`（页面结构 / 资源 / 边界静态检查）、`npm test`（Node 内置测试 + `fake-indexeddb`）、`npm run test:browser`（Playwright + 真实 Chromium）、`npm run verify`（一键执行全量检查与构建）。
- **垂直模块**：`src/modules/feed`（A）、`auth`（B）、`post`（C）、`social`（D）、`discover-admin`（E），每个模块内自带数据接口、页面入口与样式。
- **薄公共层**：`src/core/`（存储适配、事件总线、基础模型与可见性规则、数据层装配）、`src/modules/auth/rules.js`（学号/密码/昵称格式校验）、`src/modules/auth/password.js`（SHA-256 与加盐哈希）、`src/components/`（按壳层、图标、格式化、路由、主题、弹层、动态卡片与图片压缩拆分的公共 UI ES Module）、`src/styles/`（设计令牌、基础样式、公共壳层样式）。
- **IndexedDB 数据层**：主数据库 `campus-life`（对象仓库 `kv`，键 `sy_db_v1`），保留 `store` 全部 48 个对外接口（42 业务 + 6 基础）与返回值；首次打开自动从旧版 `localStorage.sy_db_v1` 迁移；IndexedDB 不可用时自动回退 `localStorage`。
- **首页信息流**：全站 / 关注 Tab、最新 / 最热排序、骨架屏、`IntersectionObserver` 无限加载、游客欢迎条、NEW 标记 + 最新动态跑马灯、右栏（每日签到卡 / 热门推荐 Top5 / 热门话题 / 推荐关注）。
- **CI 与 Pages**：`.github/workflows/ci.yml` 在 PR / push main 时执行 lint → check → Node 单测 → Chromium 浏览器测试 → build；`.github/workflows/pages.yml` 自动构建并部署 `dist/`。

---

## 3. 演示账号

种子账号密码统一为 **`Campus@2027`**：

| 角色 | 学号 | 昵称 | 说明 |
|---|---|---|---|
| 管理员 | `admin` | 管理员 | 可进入 `admin.html`，管理用户与动态 |
| 学生（组长演示号） | `2024150101` | 林小满 | 关注了 u02/u03/u04/u06，可见好友动态 `p12` |
| 学生 | `2024150102` | 陈屿 | 与 u01 互关；有一条仅自己可见的动态 `p17` |
| 学生 | `2024150103` | 周予安 | 与 u01、u06 互关；发有多图与纯文字读书笔记 |
| 其余 | `2024150104`–`2024150107` | 许知夏 / 梁一鸣 / 苏禾 / 顾北 | 密码同上 |

> 密码以「16 字节随机盐 + SHA-256（`salt:password`）」形式存在本地数据库（`src/modules/auth/password.js`），源码与存储中均不出现明文。

---

## 4. 本地运行

需要 Node.js `^20.19.0 || >=22.12.0`（Vite 8 要求；推荐 Node.js 22 LTS，开发环境使用 v22.23.2）与 npm，可先执行 `node -v` 自查。

```bash
npm install          # 安装 Vite / ESLint / fake-indexeddb / Playwright
npx playwright install chromium  # 首次运行浏览器测试前安装 Chromium
npm run dev          # 开发服务器，默认 http://localhost:5173/
npm test             # Node 纯函数、数据层与故障注入单测
npm run test:browser # 自动启动 Vite，在真实 Chromium 中运行集成测试
npm run build        # 生产构建到 dist/（base 为 /campus-life/）
npm run preview      # 预览构建产物，默认 http://localhost:4173/campus-life/
npm run verify       # lint + check + Node 单测 + 浏览器测试 + build
```

浏览器测试使用 Playwright 直接打开独立测试端口 `127.0.0.1:5174` 上的真实 Vite 页面，每个测试使用独立 Browser Context，覆盖真实 DOM、IndexedDB、Web Storage、BroadcastChannel 与焦点交互。Node 单测继续覆盖纯函数、数据契约，以及慢 IndexedDB、配额失败、延迟密码摘要等需要稳定注入的底层故障。

> v2 使用 ES Module 与 Vite，**不能直接双击 HTML 以 `file://` 打开**；请通过 `npm run dev` 或 `npm run preview` 访问。

**重置演示数据**：管理员登录后在 `admin.html` 点「重置演示数据」；或在浏览器控制台执行 `SY.store.resetDemo()`；也可以清除站点数据后刷新（会重新写入种子数据）。

---

## 5. 目录结构

```text
campus-life/
├── package.json                # npm 脚本：dev / build / preview / lint / check / test / test:browser / verify
├── vite.config.js              # Vite 多页面入口 + base（开发 /，构建与预览 /campus-life/）
├── playwright.config.js        # 固定 127.0.0.1:5174 的 Vite + Chromium 集成测试
├── eslint.config.js            # ESLint 9 扁平配置
├── index.html                  # 首页信息流（A 高龙青）
├── login.html / register.html / forgot.html   # 用户系统（B 何宇迪）
├── publish.html / post.html    # 动态发布与详情（C 曾子煜 · 核心模块）
├── profile.html / user.html    # 个人主页与用户主页（D 邓文锐）
├── discover.html / admin.html  # 发现页与管理员后台（E 张逸）
├── public/
│   └── assets/                 # Logo、头像、种子配图（构建时复制到 dist/assets/）
├── src/
│   ├── styles/                 # 全局底座：tokens.css / base.css / shell.css
│   ├── core/                   # 公共数据层
│   │   ├── storage.js          # IndexedDB 适配器 + localStorage 回退 + Web Storage 封装
│   │   ├── store-core.js       # 常量、事件总线、可见性、会话、事务与持久化核心
│   │   ├── seed.js             # 种子数据工厂 createSeed(now)
│   │   └── index.js            # 装配 5 个模块的数据接口 → store
│   ├── components/             # 公共 UI：icons / format / routing / theme / overlay / post-card / image / shell
│   └── modules/                # 按 5 人职责垂直切分：数据 + 页面 + 样式都归本人
│       ├── feed/               # A：page.js / checkin.js / seen.js / feed.css
│       ├── auth/               # B：page.js / data.js / rules.js / password.js / auth.css
│       ├── post/               # C：publish-page.js / detail-page.js / data.js / query.js / publish.css / post.css
│       ├── social/             # D：page.js / data.js / profile.css
│       └── discover-admin/     # E：discover-page.js / admin-page.js / data.js / discover-data.js / checkin-data.js / admin-data.js / discover.css / admin.css
├── scripts/check.mjs           # 本地与 CI 共用的结构与边界检查
├── tests/
│   ├── *.test.mjs              # Node 纯函数、数据层与底层故障注入单测
│   └── browser/                # Playwright 真实页面、跨标签页与注册交互测试
├── docs/
│   ├── 架构说明.md             # 分层、目录职责、垂直模块、边界规则与分工对应
│   ├── 数据契约.md             # 数据模型 + store 接口说明（写代码先看这个）
│   ├── 设计规范.md             # 令牌 / 布局 / 组件 / 命名规范
│   ├── 分工与验收对照.md       # 5 人分工、F01–F30 验收表、协作流程、报告要求
│   ├── 方案.md                 # 完整方案（分工、排期、F01–F30）
│   ├── contributing.md         # 分支与 PR 规则（对齐软工「拾影」）
│   ├── page-template.html      # 新页面模板
│   └── report-shots/           # 各人报告截图目录
└── .github/
    ├── pull_request_template.md
    ├── CODEOWNERS              # 按模块目录分配 owner
    └── workflows/
        ├── ci.yml              # lint + check + Node 单测 + Chromium 浏览器测试 + build
        └── pages.yml           # 构建并部署 GitHub Pages
```

---

## 6. 协作者快速上手

1. **先读三份文档**：`docs/数据契约.md` → `docs/架构说明.md` → `docs/设计规范.md`（再对照 `docs/分工与验收对照.md` 找到自己的模块与 F 编号）。
2. **拉代码、切分支并安装依赖**：

   ```bash
   git clone https://github.com/Gaolongqing/campus-life.git
   cd campus-life
   git checkout -b feat/auth   # 换成你的分支：feat/feed / feat/publish / feat/social / feat/discover-admin
   npm install
   npm run dev
   ```

3. **只改自己的模块目录**：
   - B 改 `src/modules/auth/` 与 `login.html / register.html / forgot.html`；
   - C 改 `src/modules/post/` 与 `publish.html / post.html`；
   - D 改 `src/modules/social/` 与 `profile.html / user.html`；
   - E 改 `src/modules/discover-admin/` 与 `discover.html / admin.html`；
   - A 负责 `src/core/`、`src/components/`、`src/styles/`、`src/modules/feed/`、工程配置与文档。
4. **页面入口写法**：HTML 只保留一个 `<script type="module" src="/src/modules/你的模块/page.js">`；入口脚本先 `import { store } from '../../core/index.js'`，并从 `src/components/` 按需导入具名函数（例如 `import { mountShell } from '../../components/shell.js'`），在 `init()` 中 `await store.ready()` 后再调用 `mountShell({ active: 'xxx' })`。业务数据只走 `store.*`，界面能力只走具名模块导出，不要直接读写 `localStorage` / `IndexedDB`。
5. **提交与 PR**：commit 遵循 `feat(scope): 简述`（如 `feat(auth): 登录页记住我`）；推送后在 GitHub 发起 PR 到 `main`，按模板填写「改动内容 / 自测结果 / 接口与配置」；本地先跑 `npm run verify`，CI 通过且无冲突后可自行合并（必需审批 0 人，可按需邀请他人审查，详见 `docs/contributing.md`）；每周日 21:00 合并窗口 + 站会集中联调。
6. **截图**：放到 `docs/report-shots/<姓名或代号>/`，每张截图提交前逐张检查内容正确、数据与报告文字一致。

---

## 7. 文档索引

| 文档 | 内容 |
|---|---|
| [docs/架构说明.md](docs/架构说明.md) | 总体分层、目录职责、5 个垂直模块、IndexedDB 适配器、边界规则与选型说明 |
| [docs/contributing.md](docs/contributing.md) | 分支与 Pull Request 规则（对齐软工「拾影」：PR 必需审批 0 人、作者自测通过可自行合并） |
| [docs/数据契约.md](docs/数据契约.md) | IndexedDB / Web Storage 键、数据模型、全部 `store` 接口签名与返回值、可见性规则、种子数据、安全与编码约定 |
| [docs/设计规范.md](docs/设计规范.md) | 双主题令牌表、响应式断点、公共组件与用法、命名规范、各模块视觉要点 |
| [docs/分工与验收对照.md](docs/分工与验收对照.md) | 5 位成员任务清单与报告截图清单、F01–F30 验收对照、排期、协作流程、报告格式要求 |
| [docs/方案.md](docs/方案.md) | 完整项目方案：选题分析、页面与权限、F01–F30、5 人分工、排期、报告与答辩口径 |
| [docs/page-template.html](docs/page-template.html) | 新页面模板（已适配 Vite / ES Module 目录） |

---

## 8. 小组成员与分工

| 代号 | 姓名 | 学号 | 模块 | 目录 | 分支 |
|---|---|---|---|---|---|
| A | 高龙青（组长） | 2024150179 | 公共框架 + 首页信息流 | `src/core/`、`src/components/`、`src/styles/`、`src/modules/feed/` | `feat/feed` |
| B | 何宇迪 | 2024150081 | 用户系统（注册 / 登录 / 找回密码） | `src/modules/auth/` | `feat/auth` |
| C | 曾子煜 | 2024150078 | 动态发布与详情（核心模块） | `src/modules/post/` | `feat/publish` |
| D | 邓文锐 | 2024150054 | 个人主页与社交关系 | `src/modules/social/` | `feat/social` |
| E | 张逸 | 2024150149 | 发现页与管理员后台 | `src/modules/discover-admin/` | `feat/discover-admin` |

> 仅用于《基于Web的编程》课程大作业演示与学习交流。