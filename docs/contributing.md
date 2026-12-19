# 分支与 Pull Request

> 规则与软工「拾影」项目（`jint-z/campus-creative-platform` 的 `docs/contributing.md`）保持一致：日常改动走 PR，作者自测通过、解决冲突后自行合并，必需审批 0 人，成员按需邀请审查。

1. 从最新的 `main` 创建或同步分支。长期模块分支：`feat/feed`（高龙青）、`feat/auth`（何宇迪）、`feat/publish`（曾子煜）、`feat/social`（邓文锐）、`feat/discover-admin`（张逸）；临时修复用 `fix/简短描述`，文档用 `docs/简短描述`，例如 `docs/setup-note`。
2. 首次开始前在仓库根目录执行 `npm install`（需要 Node.js `^20.19.0 || >=22.12.0`，推荐 22 LTS，可用 `node -v` 自查），再执行 `npx playwright install chromium` 安装浏览器测试运行时；之后用 `npm run dev` 启动本地开发服务器（默认 `http://localhost:5173/`）。v2 使用 ES Module + Vite，不能再直接双击 HTML 以 `file://` 打开。
3. 在分支上提交单一目标的修改。提交信息简述目的，例如 `feat(auth): 登录页记住我`、`fix(post): 修复九宫格末行错位`、`docs: 补充工程化说明`。检查暂存差异，确认本地配置、账号凭据、无关产物（`node_modules/`、`dist/`）未被跟踪。
4. 提交前至少运行 `npm run verify`（等价于 `npm run lint && npm run check && npm test && npm run test:browser && npm run build`）；同时用 Chrome/Edge 在 `npm run dev` 下核对浅色/深色/跟随系统、1440/1280/1024/768/390 宽度、游客态与登录态、控制台无报错。向 `main` 发起 PR，按模板填写改动内容、自测结果、接口或配置影响。
   - `npm test` 只运行 `tests/*.test.mjs`：纯函数、数据契约，以及慢 IndexedDB、配额失败、延迟密码摘要等底层故障注入。
   - `npm run test:browser` 自动启动固定于独立测试端口 `127.0.0.1:5174` 的 Vite，在真实 Chromium 中运行 `tests/browser/`。每个测试默认使用独立 Browser Context；跨标签页场景在同一 Context 打开两个真实页面。不要用手写 Fake DOM、Worker 存储替身或任意 sleep 代替浏览器条件等待。
5. 日常改动通过 PR 进入 `main`。作者完成相关自测、解决冲突和阻断问题，且 CI 全量检查（lint → check → Node 单测 → Chromium 浏览器测试 → build）通过后，可自行合并。**必需审批人数为 0**，成员可按需邀请他人审查；`.github/CODEOWNERS` 会自动请求对应模块负责人 review 作提醒，但不阻塞合并。
6. 合并方式支持 Merge commit / Squash / Rebase；合并后不自动删除源分支（长期模块分支保留），临时分支可手动删除；组员在合并后更新本地 `main`（`git checkout main && git pull`）再继续工作。
7. 目录与边界：
   - 每个成员只改自己的模块目录：`src/modules/auth/`（B）、`src/modules/post/`（C）、`src/modules/social/`（D）、`src/modules/discover-admin/`（E）、`src/modules/feed/`（A），以及对应的根 HTML。
   - 公共层（`src/core/`、`src/components/`、`src/styles/`、`public/assets/`、`package.json`、`vite.config.js`、`eslint.config.js`、`scripts/`、`tests/`、`.github/`）由组长 `@Gaolongqing` 维护，改动请先确认。
   - 页面通过 `import { store } from '../../core/index.js'` 访问数据，并从 `src/components/` 对应文件按需导入界面函数；禁止在模块中直接使用 `localStorage` / `sessionStorage` / `indexedDB` 或依赖 `window.SY` 全局对象（`npm run check` 会自动检查）。
   - 页面入口务必在 `mountShell(...)` 之前 `await store.ready()`，确保 IndexedDB 已加载完成。
   - 接口、存储结构、页面跳转约定有变化时，同步更新 `docs/数据契约.md` 与 `docs/架构说明.md`，并在 PR「接口与配置」中写明。
8. GitHub Pages 工作流位于 `.github/workflows/pages.yml`：`main` 更新后自动执行 `npm ci && npm run build` 并部署 `dist/`；仓库 Settings → Pages 的 Source 需选为 **GitHub Actions**（只需设置一次）。