# 分支与 Pull Request

> 规则与软工「拾影」项目（`jint-z/campus-creative-platform` 的 `docs/contributing.md`）保持一致：日常改动走 PR，作者自测通过、解决冲突后自行合并，必需审批 0 人，成员按需邀请审查。

1. 从最新的 `main` 创建或同步分支。长期模块分支：`feat/feed`（高龙青）、`feat/auth`（何宇迪）、`feat/publish`（曾子煜）、`feat/social`（邓文锐）、`feat/discover-admin`（张逸）；临时修复用 `fix/简短描述`，文档用 `docs/简短描述`，例如 `docs/setup-note`。
2. 在分支上提交单一目标的修改。提交信息简述目的，例如 `feat(auth): 登录页记住我`、`fix(post): 修复九宫格末行错位`、`docs: 补充后端启动说明`。检查暂存差异，确认本地配置、账号凭据、无关产物未被跟踪。
3. 执行与改动相关的检查（Chrome/Edge 直接双击或本地静态服务器打开，核对浅色/深色/跟随系统、1440/1280/1024/768/390 宽度、游客态与登录态、控制台无报错）。向 `main` 发起 PR，按模板填写改动内容、自测结果、接口或配置影响。
4. 日常改动通过 PR 进入 `main`。作者完成相关自测、解决冲突和阻断问题，且 CI 检查 `check` 通过后，可自行合并。**必需审批人数为 0**，成员可按需邀请他人审查；`.github/CODEOWNERS` 会自动请求对应模块负责人 review 作提醒，但不阻塞合并。
5. 合并方式支持 Merge commit / Squash / Rebase；合并后不自动删除源分支（长期模块分支保留），临时分支可手动删除；组员在合并后更新本地 `main`（`git checkout main && git pull`）再继续工作。
6. 涉及公共层（`css/tokens.css`、`css/base.css`、`css/components.css`、`js/seed.js`、`js/store/`、`js/store.js`、`js/ui.js`）的改动请先与组长 `@Gaolongqing` 确认；业务数据只能通过 `SY.store.*` 读写，界面能力只能通过 `SY.ui.*` 调用（页面脚本禁止直接使用 `localStorage` / `sessionStorage`，详见 `docs/架构说明.md`）；接口、数据键或页面跳转约定有变化时同步更新 `docs/数据契约.md` 并在 PR「接口与配置」中写明。
