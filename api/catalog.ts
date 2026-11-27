import type { HubMetadata, HubServer, HubTool, UpstreamTool } from './types';

import { requestClient } from '#/api/request';

const root = '/api/v1/mcphub';

export const getMetadata = () =>
  requestClient.get<HubMetadata>(`${root}/metadata`);

export const getCatalog = () =>
  requestClient.get<{ servers: HubServer[] }>(`${root}/catalog`);

/** 某个服务的工具清单：按需向上游 tools/list（60s TTL 缓存，refresh 强制重拉）。 */
export const getServerTools = (id: string, refresh = false) =>
  requestClient.get<{ error: null | string; items: UpstreamTool[] }>(
    `${root}/servers/${id}/tools`,
    { params: { refresh } },
  );

export const updateServer = (id: string, enabled: boolean) =>
  requestClient.request<HubServer>(`${root}/servers/${id}`, {
    data: { enabled },
    method: 'PATCH',
  });

/** 工具行配置：启停与审批方式（auto_approve）。 */
export const updateTool = (
  id: string,
  data: { auto_approve?: boolean; enabled?: boolean },
) =>
  requestClient.request<HubTool>(`${root}/tools/${id}`, {
    data,
    method: 'PATCH',
  });
