export interface HubMetadata {
  auth_mode: 'private_bearer_key';
  can_manage: boolean;
  dynamic_code: false;
  management_auth: 'fba_jwt';
  user_id: string;
}

/**
 * 外部服务的上游工具：按需 tools/list 拉回来只读展示，没有本地授权态。
 * id 由后端补成 `<serverId>::<toolName>`——跨服务同名工具常见（都叫 search），
 * 表格行键必须用它，不能用 name。
 */
/**
 * 本地工具行：申请、授权、Key 范围的对象。
 * `granted` 由后端按当前登录用户算好（有效授权 ∩ 工具 enabled ∩ 服务 enabled）。
 */
export interface HubTool {
  auto_approve: boolean;
  description: string;
  enabled: boolean;
  granted: boolean;
  id: string;
  input_schema: Record<string, unknown>;
  name: string;
  title: string;
}

export interface UpstreamTool {
  description: string;
  id: string;
  input_schema: Record<string, unknown>;
  name: string;
  title: string;
}

/**
 * 服务目录的投影：catalog 人人可见。
 * 上游 URL / 请求头名 / 建档人属于管理端点（external-servers），不出现在这里；
 * `tools` 是本地工具行（上游 tools/list 首次探测成功后由后端 upsert 落地），
 * 申请 / 授权 / Key 范围都指向这些行，所以目录必须带它们。
 */
export interface HubServer {
  description: string;
  enabled: boolean;
  endpoint: string;
  id: string;
  name: string;
  slug: string;
  tools: HubTool[];
}

export interface UserProfile {
  ad_account: string;
  dept: string;
  email: string;
  id: number;
  nickname: string;
  username: string;
}

export type RequestStatus = 'approved' | 'partial' | 'pending' | 'rejected';

export type KeyStatus = 'active' | 'disabled' | 'revoked';

export interface DirectoryUser {
  dept: string;
  email: string;
  has_local: boolean;
  nickname: string;
  username: string;
}

export interface HubRequest {
  applicant?: null | UserProfile;
  created_time: string;
  decided_by: null | string;
  granted_tool_ids: string[];
  id: string;
  note: null | string;
  status: RequestStatus;
  tool_ids: string[];
  user_id: string;
}

export interface HubKey {
  created_time: string;
  effective_tool_ids: string[];
  expire_time: null | string;
  id: string;
  name: string;
  owner?: null | UserProfile;
  status: KeyStatus;
  tool_ids: string[];
}

export interface HubGrant {
  active: boolean;
  created_time: string;
  generation: string;
  id: string;
  source: string;
  tool_id: string;
  user_id: string;
}

export interface HubPage<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

/**
 * 管理员登记的外部 MCP 服务。
 * 请求头的值永不回显——只回 header_names（名称列表）和 header_count，
 * 编辑时留空等用户重填；${ENV_VAR} 形态原样存在加密载荷里。
 */
export interface ExternalServer {
  created_by: number;
  created_time: string;
  description: string;
  enabled: boolean;
  endpoint: string;
  header_count: number;
  header_names: string[];
  id: string;
  name: string;
  slug: string;
  transport: string;
  url: string;
}

export interface ToolOption {
  description: string;
  disabled?: boolean;
  id: string;
  label: string;
  reason?: string;
  server: string;
}

/**
 * 平台 API：一个 REST 端点（由后端从 OpenAPI 生成）。
 * 与 MCP 侧的 HubTool 是两套东西——这里是「HTTP 方法 + 路径」，
 * 授权与 Key 范围都指向端点 id。
 */
export interface ApiEndpoint {
  deprecated: boolean;
  description: string;
  enabled: boolean;
  granted: boolean;
  id: string;
  input_schema: Record<string, unknown>;
  method: string;
  path: string;
  summary: string;
  tag: string;
}

/** 端点目录按 tag 分组：一个 tag 一块，块内是它的端点。 */
export interface ApiModule {
  endpoints: ApiEndpoint[];
  tag: string;
}

export type ApiRequestStatus =
  | 'approved'
  | 'partial'
  | 'pending'
  | 'rejected';

/** 平台 API 的申请单：与 MCP 侧的 HubRequest 同形，只是申请的是端点。 */
export interface ApiRequestRow {
  applicant?: null | UserProfile;
  created_time: string;
  decided_by: null | string;
  endpoint_ids: string[];
  granted_endpoint_ids: string[];
  id: string;
  note: null | string;
  status: ApiRequestStatus;
  user_id: string;
}

/** 平台 API 的授权记录：与 MCP 侧的 HubGrant 同形，带端点摘要。 */
export interface ApiGrantRow {
  active: boolean;
  created_time: string;
  /** 端点摘要；端点被软下线或直授接口的返回里没有这一项。 */
  endpoint?: ApiEndpoint | null;
  endpoint_id: string;
  generation: string;
  id: string;
  source: string;
}

/** 平台 API 的 Key：与 MCP 侧的 HubKey 同形，范围是端点。 */
export interface ApiKeyRow {
  created_time: string;
  effective_endpoint_ids: string[];
  endpoint_ids: string[];
  expire_time: null | string;
  id: string;
  name: string;
  owner?: null | UserProfile;
  status: KeyStatus;
}
