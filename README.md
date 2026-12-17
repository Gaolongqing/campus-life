# 荔园圈 · 校园生活圈

> 《基于Web的编程》大作业 · 题目一「校园生活交友平台」｜ 5 人小组协作项目
> **纯静态站点：HTML5 + CSS3 + 原生 JavaScript，无框架、无构建、无后端**，数据持久化在浏览器 `localStorage`。

![status](https://img.shields.io/badge/status-P0%20%E9%AA%A8%E6%9E%B6%20v0.1-1f7a5c)
![stack](https://img.shields.io/badge/stack-HTML5%20%2B%20CSS3%20%2B%20Vanilla%20JS-e0483e)
![license](https://img.shields.io/badge/use-course--project-b87a14)

---

## 1. 项目简介

**荔园圈**是一个面向大学生的校园生活分享与交友平台：用户可以注册登录、发布多图图文动态、参与话题、点赞 / 收藏 / 转发 / 评论，关注感兴趣的同学并浏览「关注动态」，在个人主页查看历史动态与相册，管理员可以管理用户与动态。

- **视觉体系**：沿用软件工程课程项目「拾影」v3.0 的双主题设计（浅色 Porcelain Sunlight / 深色 Obsidian Studio），令牌前缀 `--cl-`，代码为原生重写。
- **课程要求**：全部必做模块（用户系统、动态发布、首页信息流、个人主页与社交）+ **全部可选亮点**（F04、F05、F16–F19、F23–F25、F27–F30）。
- **不做的事**：不做真实后端、不做音视频上传（题目只要求图文动态，图片支持本地上传与链接两种来源）。

**在线预览（GitHub Pages，开启后生效）**：<https://gaolongqing.github.io/campus-life/>

---

## 2. 当前进度

| 阶段 | 状态 | 说明 |
|---|---|---|
| **P0 骨架 v0.1** | ✅ 已完成（2026-12-16） | GitHub 仓库 + 公共层 + 种子数据 + 可运行的首页信息流 + 9 个空页面骨架 + 文档 + CI |
| P1 核心功能 v0.5 | ⬜ 12/21–12/27 | B 用户系统、C 发布与详情、D 个人主页与社交、E 发现页与后台，A 联调 |
| P2 可选功能与打磨 v1.0 | ⬜ 12/28–1/3 | 可选功能全部实现、响应式与异常态走查 |
| P3 验收与报告 v1.1 | ⬜ 1/4–1/8 | 集成回归、报告与截图、答辩准备 |

P0 已具备：

- 设计令牌 `css/tokens.css`（双主题 `--cl-*`）+ 基础样式 + 公共组件（侧栏 232/74、毛玻璃顶栏、移动端底部导航、按钮、头像、chip、动态卡片、九宫格、Toast、Modal、下拉菜单、骨架屏、空状态）。
- 数据层 `js/store/`（入口 `js/store.js`）：核心 `core.js` + 六个领域模块 `auth / posts / social / discover / admin`，对外 45 个 `SY.store` 接口与存储键保持不变。账号（注册 / 登录 / 记住我 / 5 次冻结 / 改密 / 找回 / 封禁 / 重置资料）、动态（发布 / 编辑 / 删除 / 点赞 / 收藏 / 转发 / 评论 / 可见范围 / 热门排序）、社交（关注 / 取关 / 粉丝 / 互关 / 推荐）、搜索、话题、签到、管理员统计与下架、草稿、重置演示数据。
- 种子数据 `js/seed.js`：8 个账号（1 管理员 + 7 学生）、18 条校园动态（含纯文字、多图、好友可见、仅自己可见）、19 条关注关系（7 对互关）、31 条评论；17 张种子配图 + 7 张头像。
- 首页信息流：全站 / 关注 Tab、最新 / 最热排序、骨架屏、`IntersectionObserver` 无限加载、游客欢迎条、NEW 标记 + 最新动态跑马灯、右栏（每日签到卡 / 热门推荐 Top5 / 热门话题 / 推荐关注）。
- 每个页面的空壳占位（login / register / forgot / publish / post / profile / user / discover / admin），每个占位页都写清了负责人与待实现要点。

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

> 密码以「16 字节随机盐 + SHA-256（`salt:password`）」形式存在 `localStorage`，源码与存储中均不出现明文。

---

## 4. 本地运行

**方式一（最简单）**：直接双击 `index.html`，用 Chrome / Edge 打开即可（全部资源用相对路径，不使用 ES Module，`file://` 可运行）。

**方式二（本地服务器，推荐）**：在项目目录下执行

```bash
python -m http.server 8080
# 浏览器访问 http://localhost:8080/
```

**重置演示数据**：管理员登录后在 `admin.html` 点「重置演示数据」；或在浏览器控制台执行 `localStorage.removeItem('sy_db_v1')` 后刷新；也可以在控制台调用 `SY.store.resetDemo()`。

---

## 5. 目录结构

```text
campus-life/
├── index.html                 # 首页信息流（A 高龙青）
├── login.html / register.html / forgot.html   # 用户系统（B 何宇迪）
├── publish.html / post.html   # 动态发布与详情（C 曾子煜 · 核心模块）
├── profile.html / user.html   # 个人主页与用户主页（D 邓文锐）
├── discover.html / admin.html # 发现页与管理员后台（E 张逸）
├── css/
│   ├── tokens.css             # 设计令牌：双主题 --cl-*（公共，A 维护）
│   ├── base.css               # reset / 排版 / 可访问性（公共）
│   ├── components.css         # 壳层与公共组件（公共）
│   └── pages/                 # 页面专属样式：feed / auth / publish / post / profile / discover / admin
├── js/
│   ├── seed.js                # 种子数据（公共）
│   ├── store.js               # 数据层入口：最后加载并清理内部句柄（公共）
│   ├── store/                 # 数据层领域模块：core / auth / posts / social / discover / admin（公共）
│   ├── ui.js                  # 公共 UI：mountShell / postCard / toast / modal / 事件委托（公共）
│   ├── checkin.js             # 首页签到卡（A）
│   ├── feed.js                # 首页信息流（A）
│   ├── auth.js / publish.js / post.js / profile.js / discover.js / admin.js   # 各页脚本占位
├── assets/
│   ├── logo.svg               # 品牌 Logo（珊瑚色光圈快门点）
│   ├── avatars/a01–a07.jpg    # 种子头像
│   └── seed/s01–s17.jpg       # 种子配图
├── docs/
│   ├── 方案.md                # 完整方案 v0.6（分工、排期、F01–F30）
│   ├── 架构说明.md            # 分层、目录职责、数据层领域拆分、边界规则与分工对应
│   ├── 数据契约.md            # 数据模型 + store 接口说明（写代码先看这个）
│   ├── 设计规范.md            # 令牌 / 布局 / 组件 / 命名规范
│   ├── 分工与验收对照.md      # 5 人分工、F01–F30 验收表、协作流程、报告要求
│   ├── contributing.md        # 分支与 PR 规则（对齐软工「拾影」）
│   ├── page-template.html     # 新页面模板（复制到根目录改 4 处即可）
│   └── report-shots/          # 各人报告截图目录
└── .github/
    ├── pull_request_template.md
    ├── CODEOWNERS
    └── workflows/ci.yml       # JS 语法 + 页面壳层 + 资源引用 + 绝对路径 + 数据层边界检查
```

---

## 6. 协作者快速上手

1. **先读三份文档**：`docs/数据契约.md` → `docs/设计规范.md` → `docs/分工与验收对照.md`（找到自己的模块与 F 编号）。
2. **拉代码、切分支**：

   ```bash
   git clone https://github.com/Gaolongqing/campus-life.git
   cd campus-life
   git checkout -b feat/auth   # 换成你的分支：feat/feed / feat/publish / feat/social / feat/discover-admin
   ```

3. **改页面**：复制 `docs/page-template.html` 到根目录 → 改标题、`data-page`、页面 CSS / JS 引用 → 在 `js/你的脚本.js` 的 `init()` 里 `SY.ui.mountShell({ active: 'xxx' })` 后写业务逻辑。
4. **只改自己的文件**：公共层（`css/tokens.css`、`base.css`、`components.css`、`js/seed.js`、`js/store/*`、`js/store.js`、`js/ui.js`）与 `assets/` 由 A 维护，需要改动先提需求；业务数据只走 `SY.store.*`，界面能力走 `SY.ui.*`。
5. **提交与 PR**：commit 遵循 `feat(scope): 简述`（如 `feat(auth): 登录页记住我`）；推送后在 GitHub 发起 PR 到 `main`，按模板填写「改动内容 / 自测结果 / 接口与配置」；作者自测通过、解决冲突且 CI 通过后可自行合并（必需审批 0 人，可按需邀请他人审查，规则见 `docs/contributing.md`）；每周日 21:00 合并窗口 + 站会集中联调。
6. **截图**：放到 `docs/report-shots/<姓名或代号>/`，每张截图提交前逐张检查内容正确、数据与报告文字一致。

---

## 7. 文档索引

| 文档 | 内容 |
|---|---|
| [docs/方案.md](docs/方案.md) | 完整项目方案 v0.6：选题分析、架构、页面与权限、F01–F30、5 人分工、排期、报告与答辩口径 |
| [docs/架构说明.md](docs/架构说明.md) | 总体分层、目录职责、数据层领域拆分、边界规则、5 人分工对应与选型说明 |
| [docs/contributing.md](docs/contributing.md) | 分支与 Pull Request 规则（对齐软工「拾影」：PR 必需审批 0 人、作者自测通过可自行合并） |
| [docs/数据契约.md](docs/数据契约.md) | `localStorage` 键、数据模型、全部 `SY.store` 接口签名与返回值、可见性规则、种子数据、安全与编码约定 |
| [docs/设计规范.md](docs/设计规范.md) | 双主题令牌表、响应式断点、公共组件与用法、命名规范、各模块视觉要点、与软工拾影的沿用对照 |
| [docs/分工与验收对照.md](docs/分工与验收对照.md) | 5 位成员任务清单与报告截图清单、F01–F30 验收对照、排期、协作流程、报告格式要求 |
| [docs/page-template.html](docs/page-template.html) | 新页面模板 |

---

## 8. 小组成员与分工

| 代号 | 姓名 | 学号 | 模块 | 分支 |
|---|---|---|---|---|
| A | 高龙青（组长） | 2024150179 | 公共框架 + 首页信息流 | `feat/feed` |
| B | 何宇迪 | 2024150081 | 用户系统（注册 / 登录 / 找回密码） | `feat/auth` |
| C | 曾子煜 | 2024150078 | 动态发布与详情（核心模块：图文发布 / 九宫格 / 详情评论 / 话题 / 可见范围） | `feat/publish` |
| D | 邓文锐 | 2024150054 | 个人主页与社交关系（关注 / 收藏 / 转发 / 相册墙） | `feat/social` |
| E | 张逸 | 2024150149 | 发现页与管理员后台 | `feat/discover-admin` |

> 仅用于《基于Web的编程》课程大作业演示与学习交流。
