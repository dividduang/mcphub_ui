import type { HubPage, HubRequest } from './types';

import { requestClient } from '#/api/request';

const root = '/api/v1/mcphub';

export const getRequests = (page: number, size: number) =>
  requestClient.get<HubPage<HubRequest>>(`${root}/requests`, {
    params: { page, size },
  });

export const getAdminRequests = (page: number, size: number) =>
  requestClient.get<HubPage<HubRequest>>(`${root}/admin/requests`, {
    params: { page, size },
  });

export const submitRequest = (tool_ids: string[], note?: string) =>
  requestClient.post<HubRequest>(`${root}/requests`, { note, tool_ids });

export const decideRequest = (id: string, approve_tool_ids: string[]) =>
  requestClient.post<HubRequest>(`${root}/requests/${id}/decision`, {
    approve_tool_ids,
  });
