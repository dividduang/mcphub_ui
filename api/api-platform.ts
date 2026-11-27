import type {
  ApiEndpoint,
  ApiGrantRow,
  ApiKeyRow,
  ApiModule,
  ApiRequestRow,
  DirectoryUser,
  HubPage,
  UserProfile,
} from './types';

import { requestClient } from '#/api/request';

/**
 * 平台 API 的请求层：FBA 自己的 REST 接口。
 *
 * 与 MCP 侧同模块、不同路径（/api/v1/mcphub/api），权限模型一致：
 * 读按登录身份，写按 sys:mcphub:manage。
 * 凭据是 API Key（ak_xxx），调用时放在 X-Api-Key 头——
 * 前端只负责展示，不参与任何凭证拼装。
 */
const root = '/api/v1/mcphub/api';

export interface ApiCatalog {
  modules: ApiModule[];
}

export interface ApiGrantList {
  items: ApiGrantRow[];
  user: null | UserProfile;
}

/** 目录重新同步后的统计：新建 / 更新 / 退役的端点数。 */
export interface ApiCatalogSyncStats {
  created: number;
  retired: number;
  updated: number;
}

export interface ApiResolvedUser {
  email: string;
  id: number;
  nickname: string;
  provisioned: boolean;
  username: string;
}

/** 端点目录（按 tag 分组）。 */
export const getApiCatalog = () =>
  requestClient.get<ApiCatalog>(`${root}/catalog`);

/** 我提交过的申请。 */
export const getApiRequests = (page: number, size: number) =>
  requestClient.get<HubPage<ApiRequestRow>>(`${root}/requests`, {
    params: { page, size },
  });

/** 提交申请；返回单据（status 决定文案：已授予 / 部分授予 / 待处理）。 */
export const submitApiRequest = (endpoint_ids: string[], note?: string) =>
  requestClient.post<ApiRequestRow>(`${root}/requests`, {
    endpoint_ids,
    note,
  });

/** 全部用户的申请（管理视角）。 */
export const getAdminApiRequests = (page: number, size: number) =>
  requestClient.get<HubPage<ApiRequestRow>>(`${root}/admin/requests`, {
    params: { page, size },
  });

/** 审批：勾选本次批准的端点，全不选即拒绝。 */
export const decideApiRequest = (
  id: string,
  approve_endpoint_ids: string[],
) =>
  requestClient.post<ApiRequestRow>(`${root}/requests/${id}/decision`, {
    approve_endpoint_ids,
  });

/** 我的授权。 */
export const getApiGrants = () =>
  requestClient.get<ApiGrantList>(`${root}/grants`);

/** 指定用户的授权（管理视角）。 */
export const getAdminApiGrants = (user_id: string) =>
  requestClient.get<ApiGrantList>(`${root}/admin/grants`, {
    params: { user_id },
  });

/** 直接授予。 */
export const grantApiEndpoints = (
  user_id: string,
  endpoint_ids: string[],
) => requestClient.post<ApiGrantRow[]>(`${root}/grants`, {
  endpoint_ids,
  user_id,
});

/** 撤销授权。 */
export const revokeApiGrant = (id: string) =>
  requestClient.delete<{ active: false; id: string }>(`${root}/grants/${id}`);

/** 员工目录搜索。 */
export const searchApiDirectory = (keyword: string) =>
  requestClient.get<DirectoryUser[]>(`${root}/users`, {
    params: { keyword, limit: 20 },
  });

/** 按 AD 账号解析 / LDAP 建档。 */
export const resolveApiGrantUser = (account: string) =>
  requestClient.post<ApiResolvedUser>(`${root}/users/resolve`, { account });

/** 我的 API Key 列表。 */
export const getApiKeys = (page: number, size: number) =>
  requestClient.get<HubPage<ApiKeyRow>>(`${root}/keys`, {
    params: { page, size },
  });

/** 创建 API Key；secret 只在这一次返回。 */
export const createApiKey = (data: {
  endpoint_ids: string[];
  expire_time: null | string;
  name: string;
}) =>
  requestClient.post<{ key: ApiKeyRow; secret: string }>(`${root}/keys`, data);

/** 改名 / 停启用 / 改范围。 */
export const updateApiKey = (
  id: string,
  data: { enabled?: boolean; endpoint_ids?: string[]; name?: string },
) =>
  requestClient.request<ApiKeyRow>(`${root}/keys/${id}`, {
    data,
    method: 'PATCH',
  });

/** 永久撤销。 */
export const revokeApiKey = (id: string) =>
  requestClient.delete<ApiKeyRow>(`${root}/keys/${id}`);

/** 删除已撤销的 Key。 */
export const purgeApiKey = (id: string) =>
  requestClient.post<{ deleted: boolean; id: string }>(
    `${root}/keys/${id}/purge`,
  );

/** 重新同步 OpenAPI 目录（管理端）：返回本次同步的统计，不是目录本身。 */
export const refreshApiCatalog = () =>
  requestClient.post<ApiCatalogSyncStats>(`${root}/refresh`);

/** 端点启停（管理端）。 */
export const updateApiEndpoint = (id: string, enabled: boolean) =>
  requestClient.request<ApiEndpoint>(`${root}/endpoints/${id}`, {
    data: { enabled },
    method: 'PATCH',
  });
