# 轻量任务与安排实施计划

**目标：** 添加能够保存、安排、关联并回看的个人任务页面。

**架构：** 独立 workItem 实体；复用 SQLite 实体存储、鉴权、备份与乐观版本。React 任务页由数据派生函数、会话变更、任务表单、行组件和七日安排组成，不引入依赖。现有 AI task 保持原义。

**执行方式：** 当前会话逐项实施，验证后提交到现有 codex/studio-visual-system 分支；保留旧编辑器草案。

- [ ] 在 tests/work-items.test.mjs 编写日期、分组、持久化、冲突、引用和备份测试，先验证失败。
- [ ] packages/content/work-item.mjs 定义输入契约，index.d.ts 导出 WorkItem。packages/storage/index.mjs 提供 saveWorkItem / removeWorkItem 与引用保护。
- [ ] apps/api/platform.mjs 添加 state.workItems 与 CRUD；API 测试验证鉴权、缺失版本、409、日期和引用。
- [ ] apps/studio/src/lib/work-items.mjs 与声明实现本地日历日、未来七天、排序、分组和概览派生。
- [ ] apps/studio/src/planner 创建 TaskDialog、TaskRow、WeekAgenda、useWorkItems 与 planner.css；views/TaskPlanner.tsx 实现快速添加、筛选、搜索、安排和任务变更。
- [ ] App.tsx 侧栏和路由、WorkspaceControls 命令、Overview 今日任务入口接入。
- [ ] tests/work-items.e2e.mjs 使用临时数据库验证真实流程与响应布局，查看桌面 / 深色 / 手机截图。
- [ ] 运行全部串行单元 / API 测试、类型检查、构建及平台回归；更新 README 和设计记录。
- [ ] 核对 diff，仅提交任务相关变更，推送 GitHub 与 Gitee 并核对结果。

关键失败行为：无效日期与时间返回 400；关联丢失 400；缺少记录 404；过期版本及被引用的项目 / 文档删除返回 409；失败表单保留输入，快捷变更不伪装成功。
