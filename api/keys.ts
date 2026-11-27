import type { HubKey, HubPage } from './types';

import { requestClient } from '#/api/request';

const root = '/api/v1/mcphub';

export const getKeys = (page: number, size: number) =>
  requestClient.get<HubPage<HubKey>>(`${root}/keys`, { params: { page, size } });

export const createKey = (data: {
  expire_time: null | string;
  name: string;
  tool_ids: string[];
}) => requestClient.post<{ key: HubKey; secret: string }>(`${root}/keys`, data);

export const updateKey = (
  id: string,
  data: { enabled?: boolean; name?: string; tool_ids?: string[] },
) =>
  requestClient.request<HubKey>(`${root}/keys/${id}`, {
    data,
    method: 'PATCH',
  });

export const revokeKey = (id: string) =>
  requestClient.delete<HubKey>(`${root}/keys/${id}`);

export const purgeKey = (id: string) =>
  requestClient.post<{ deleted: boolean; id: string }>(
    `${root}/keys/${id}/purge`,
  );
