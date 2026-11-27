# MCP Hub 前端插件

面向**使用者**的 MCP Hub：管理员在「MCP服务器」页登记服务 → 用户创建一把 Bearer Key
→ 贴进 MCP 客户端。登记入口在侧边栏独立菜单（`sys:mcphub:manage`），与用户面彻底分开。

同一副骨架还有第二条链路——**平台 API**：FBA 自己的 REST 端点目录（由后端从 OpenAPI 生成）
→ 申请端点权限 → 审批 → 建一把 API Key（`ak_xxx`）→ 调用时放在 `X-Api-Key` 头里。
它不是新菜单，而是**页面内的 tab**：服务目录页多一个「平台 API」，用户面多一个「API Keys」，
管理后台多两个「API 审批 / API 授权」。

> UI 契约与后端 `/api/v1/mcphub` 保持一致；后端见 https://github.com/dividduang/mcphub。
> 3.0 起后端不再内置任何服务：目录里的服务器全部来自「MCP服务器」页的手动登记。
> 选中服务时前端按需拉取上游工具清单（`GET /servers/{id}/tools`，后端 60s 缓存），
> 探测成功即 upsert 进本地工具行——申请 / 授权 / Key 范围都指向这些行。
> **调用受工具范围约束**：Key 出站前按工具名校验，范围外 403；没有绑定的 Key
> 什么都调不了。端点即 `/mcp/ext-<标识>`。
> 平台 API 侧同理：Key 范围 = 绑定的端点集合，范围外 403，过期 / 撤销 401。

## 安装

本仓库根目录内容复制到 FBA UI 的 `apps/web-antdv-next/src/plugins/mcphub/`，
不要再套一层目录。需要支持现有插件 route/page 自动发现的 FBA UI、
Ant Design Vue 与现有 `requestClient`；本插件无额外 npm 依赖，不覆盖主工程
环境文件或 lock。后端运行迁移生成菜单，并按后端 README 配置
`MCPHUB_PUBLIC_BASE_URL`。

## 结构

```text
routes/index.ts              四条路由的意图声明（backend 模式下路由来自后端菜单，见下）
api/                         与后端 1:1 的请求层 + 纯函数（状态语义、时间格式、范围拆分、工具标签）
  api-platform.ts            平台 API 的请求层（前缀 /api/v1/mcphub/api）
  api-endpoints.ts           端点纯函数：分组 / 搜索 / 全选 / 禁用态 / 参数名（有单测）
components/
  status-dot.vue             唯一的状态表达：6px 方块 + 等宽文字，不用彩色 pill
  scope-readout.vue          一把 Key 的范围读数（可用 / 绑定，0/0 即什么都调不了）
  key-card.vue               Key 行：芯片图形 + 状态 + 有效期 + 范围读数 + 操作槽
  api-key-card.vue           平台 API 的 Key 行（同一副骨架，范围数的是端点）
  endpoint-block.vue         服务端点 + 客户端配置（用户面与登记页复用）
  api-endpoint-picker.vue    端点多选（申请 / 审批 / 授权 / Key 范围共用，按模块分组）
  api-usage-block.vue        平台 API 接入信息（X-Api-Key 的 curl 示例，只放占位符）
  secret-once-modal.vue      一次性密钥展示
  tool-picker.vue            工具多选（申请 / 授权 / Key 范围共用，带搜索与全选）
views/
  index.vue                  用户面外壳：服务目录 / 我的申请 / 我的 Keys / API Keys 四个标签
  catalog.vue                服务目录外壳：外部 MCP 服务 / 平台 API 两个 tab
  catalog-external.vue       外部 MCP 服务目录（左侧服务导航 + 右侧本地工具表 + 申请入口）
  catalog-api.vue            平台 API 端点目录（左侧模块导航 + 右侧端点表 + 申请入口）
  requests.vue               我的申请（本人记录与结果）
  keys.vue                   我的 Keys（MCP Key 行列表 + 创建/编辑时选工具范围）
  api-keys.vue               API Keys（平台 API Key 行列表 + 创建/编辑时选端点范围）
  admin/index.vue            管理后台外壳（申请审批 / 用户授权 / API 审批 / API 授权，?tab= 深链）
  admin/approvals.vue        申请审批（勾选本次实际批准项，全不选即拒绝）
  admin/grants.vue           用户授权（搜本地用户 / AD 账号建档，直授或撤销）
  admin/api-approvals.vue    平台 API 的申请审批
  admin/api-grants.vue       平台 API 的直接授权
  external.vue               MCP 服务器登记（管理）
```

## 设计约定

- **一个亮点**：整站只有 Key 行带「芯片」图形，是唯一带填充色的地方；其余全部中性表面。
- **签名细节**：所有状态都是 `6px 方块 + 等宽文字`，范围一律画成 `可用 / 绑定` 的读数。
  全站不出现彩色 pill。
- **图标**：只用 `@vben-core/base/icons` 离线白名单内的图标（实际全是 `mdi:*`），16px，与文字角色同色。
- **间距**：4px 网格；导航行 32px、组间距 24、节标题距自身内容 8。
- **数字**：`font-mono tabular-nums`，全站一种时间格式（`zh-CN` 24 小时制）。
- **动效**：只过渡 color / background / border / opacity / transform。

## 后端契约

用户面与管理面都走 `requestClient`（FBA 登录 JWT）。MCP Key 不用于任何 REST 调用。

| 方法 | 路径 | 用途 | 权限 |
| --- | --- | --- | --- |
| GET | `/api/v1/mcphub/metadata` | `can_manage` 等 | 登录用户 |
| GET | `/api/v1/mcphub/catalog` | 服务目录（含本地工具行、`granted` / `auto_approve` / `enabled` 标记） | 登录用户 |
| GET | `/api/v1/mcphub/servers/{id}/tools` | 拉取上游工具清单并落库（60s 缓存，`refresh` 强制重拉） | 登录用户 |
| PATCH | `/api/v1/mcphub/tools/{id}` | 工具启停 / 审批方式（`auto_approve`） | `sys:mcphub:manage` |
| GET | `/api/v1/mcphub/requests` | 我的申请历史 | 登录用户（仅本人） |
| POST | `/api/v1/mcphub/requests` | 提交申请（`tool_ids`） | 登录用户 |
| GET | `/api/v1/mcphub/admin/requests` | 全部申请（管理视角） | `sys:mcphub:manage` |
| POST | `/api/v1/mcphub/requests/{id}/decision` | 审批（`approve_tool_ids`，空即拒绝） | `sys:mcphub:manage` |
| GET | `/api/v1/mcphub/grants` | 我的授权清单 | 登录用户（仅本人） |
| GET | `/api/v1/mcphub/admin/grants` | 指定用户的授权 | `sys:mcphub:manage` |
| POST | `/api/v1/mcphub/grants` | 直接授权（`user_id` + `tool_ids`） | `sys:mcphub:manage` |
| DELETE | `/api/v1/mcphub/grants/{id}` | 撤销授权 | `sys:mcphub:manage` |
| GET | `/api/v1/mcphub/users` | 本地用户搜索 | `sys:mcphub:manage` |
| POST | `/api/v1/mcphub/users/resolve` | 按 AD 账号解析 / 建档 | `sys:mcphub:manage` |
| GET | `/api/v1/mcphub/keys` | 我的 Key 列表 | 登录用户（仅本人） |
| POST | `/api/v1/mcphub/keys` | 创建 Key（`tool_ids` ⊆ 已授权，一次性返回 secret） | 登录用户 |
| PATCH | `/api/v1/mcphub/keys/{id}` | 改名 / 停启用 / 改工具范围 | 登录用户（仅本人） |
| DELETE | `/api/v1/mcphub/keys/{id}` | 永久撤销 | 登录用户（仅本人） |
| POST | `/api/v1/mcphub/keys/{id}/purge` | 删除已撤销的 Key | 登录用户（仅本人） |
| PATCH | `/api/v1/mcphub/servers/{id}` | 服务启停 | `sys:mcphub:manage` |
| GET | `/api/v1/mcphub/external-servers` | MCP服务器列表（只回头名，不回值） | `sys:mcphub:manage` |
| POST | `/api/v1/mcphub/external-servers` | 增加 MCP 服务器 | `sys:mcphub:manage` |
| PATCH | `/api/v1/mcphub/external-servers/{id}` | 改 MCP 服务器；`headers` 整张替换 | `sys:mcphub:manage` |
| DELETE | `/api/v1/mcphub/external-servers/{id}` | 删除 MCP 服务器 | `sys:mcphub:manage` |

### 平台 API（前缀 `/api/v1/mcphub/api`）

FBA 自己的 REST 端点：目录由后端从 OpenAPI 生成，权限模型与 MCP 侧一致
（读按登录身份，写按 `sys:mcphub:manage`）。调用凭据是 API Key（`ak_xxx`），
放在 `X-Api-Key` 头里，与登录 JWT 互不干扰。

| 方法 | 路径 | 用途 | 权限 |
| --- | --- | --- | --- |
| GET | `/api/v1/mcphub/api/catalog` | 端点目录（按 tag 分组，带 `granted` 标记） | 登录用户 |
| GET | `/api/v1/mcphub/api/requests` | 我的申请 | 登录用户（仅本人） |
| POST | `/api/v1/mcphub/api/requests` | 提交申请（`endpoint_ids`） | 登录用户 |
| GET | `/api/v1/mcphub/api/admin/requests` | 全部申请（管理视角） | `sys:mcphub:manage` |
| POST | `/api/v1/mcphub/api/requests/{id}/decision` | 审批（`approve_endpoint_ids`，空即拒绝） | `sys:mcphub:manage` |
| GET | `/api/v1/mcphub/api/grants` | 我的授权清单 | 登录用户（仅本人） |
| GET | `/api/v1/mcphub/api/admin/grants` | 指定用户的授权 | `sys:mcphub:manage` |
| POST | `/api/v1/mcphub/api/grants` | 直接授权（`user_id` + `endpoint_ids`） | `sys:mcphub:manage` |
| DELETE | `/api/v1/mcphub/api/grants/{id}` | 撤销授权 | `sys:mcphub:manage` |
| GET | `/api/v1/mcphub/api/users` | 本地用户搜索 | `sys:mcphub:manage` |
| POST | `/api/v1/mcphub/api/users/resolve` | 按 AD 账号解析 / 建档 | `sys:mcphub:manage` |
| GET | `/api/v1/mcphub/api/keys` | 我的 API Key 列表 | 登录用户（仅本人） |
| POST | `/api/v1/mcphub/api/keys` | 创建 API Key（`endpoint_ids` ⊆ 已授权，一次性返回 secret） | 登录用户 |
| PATCH | `/api/v1/mcphub/api/keys/{id}` | 改名 / 停启用 / 改端点范围 | 登录用户（仅本人） |
| DELETE | `/api/v1/mcphub/api/keys/{id}` | 永久撤销 | 登录用户（仅本人） |
| POST | `/api/v1/mcphub/api/keys/{id}/purge` | 删除已撤销的 Key | 登录用户（仅本人） |
| POST | `/api/v1/mcphub/api/refresh` | 重新同步 OpenAPI 目录 | `sys:mcphub:manage` |
| PATCH | `/api/v1/mcphub/api/endpoints/{id}` | 端点启停（`enabled`） | `sys:mcphub:manage` |

## 路由与菜单

本项目的 `accessMode` 是 `backend`：**路由来自后端 `sys_menu`，`plugins/**/routes/*.ts` 在 backend 模式下不参与路由生成**（只在 `frontend` / `mixed` 模式生效）。所以插件里保留 `routes/index.ts` 只为声明意图，真正要种的是四条菜单行，组成一棵子树：

| path | component | name | perms |
| --- | --- | --- | --- |
| `/plugins/mcphub` | 无（父级目录） | `PluginMcpHub` | 空 |
| `/plugins/mcphub/catalog` | `/plugins/mcphub/views/index` | `PluginMcpHubUser` | 空（所有登录用户） |
| `/plugins/mcphub/external` | `/plugins/mcphub/views/external` | `PluginMcpHubExternal` | `sys:mcphub:manage` |
| `/plugins/mcphub/admin` | `/plugins/mcphub/views/admin/index` | `PluginMcpHubAdmin` | `sys:mcphub:manage` |

- 侧边栏渲染成 `MCP Hub ▾`，下面挂三个子菜单（服务目录 / MCP服务器 / 管理后台）。
- 父级目录**不能带 component**：backend 模式下 `generateAccessible` 会删掉有子路由的记录的
  component（避免多层 BasicLayout），父级只做分组，由 vue-router redirect 到第一个子菜单。
- 用户面子菜单不设 `perms`，绑给全部有效角色 → 人人可见。
- 登记子菜单 `perms='sys:mcphub:manage'`，只绑给具备该权限的角色 → 侧边栏与路由双重门控；
  FBA 超管在 `get_sidebar` 里拿全量菜单，不受角色绑定限制。
- 菜单 / 路由图标只能取 `@vben-core/base/icons` 离线白名单内的图标（remote iconify 被禁用，
  不在名单内干脆不渲染）：`mdi:key-outline` / `mdi:cube-outline` / `mdi:server-outline` /
  `mdi:cog-outline`；同理 `IconifyIcon` 也不要用白名单外的图标。

MCP服务器页的上游地址：面向自建部署，http / https 与内网地址都允许，唯一硬性要求是
主机名能经系统 DNS 解析。请求头值支持 `${ENV_VAR}`，出站时才展开。
默认种子：初始化会种一个 DeepWiki（免费、无需 API Key），见后端
`sql/postgresql/20261120_02_seed_external.sql`。

深链：`/plugins/mcphub/catalog?tab=keys`、`/plugins/mcphub/admin?tab=grants`、
`/plugins/mcphub/catalog?tab=api-keys`、`/plugins/mcphub/admin?tab=api-approvals`。

**平台 API 不加菜单**：它是页面内的 tab——服务目录页里的「平台 API」、用户面里的
「API Keys」、管理后台里的「API 审批 / API 授权」。上表的四条菜单行一个都不动，
平台 API 的权限仍由 `sys:mcphub:manage` 这条 perms 门控（写在接口上，前端只按后端返回的
`can_manage` 决定要不要给管理员入口）。

## 用户流程

两条链路，同一副骨架：

1. **MCP 服务**：管理员登记 MCP 服务器 → 用户在「服务目录」看到服务与工具 →
   勾选申请 → 管理员审批 → 授权生效 → 建一把 Bearer Key（绑工具范围）→ 贴进 MCP 客户端。
2. **平台 API**：管理员刷新 OpenAPI 目录 → 用户在「服务目录 → 平台 API」看到端点 →
   勾选申请 → 管理员在「API 审批」批准 → 「API 授权」里也可直接授予 →
   建一把 API Key（绑端点范围）→ 调用时带 `X-Api-Key` 头。

两条链路的凭证都**只在创建时显示一次**，页面只放占位符，不替用户保管明文。

## 卸载

停服务后删 `src/plugins/mcphub/`、删菜单行、重新构建。只删前端不会撤销后端授权或
MCP Key，要停用先在后端撤销。

## 反馈

问题反馈：https://github.com/dividduang/mcphub_ui/issues。附前后端版本与脱敏错误，
不上传 MCP Key、JWT、用户数据或私有环境配置。仓库公开上传不等于插件市场收录。
