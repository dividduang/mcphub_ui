import type { ExternalServer } from './types';

import { requestClient } from '#/api/request';

const root = '/api/v1/mcphub';

export const getExternalServers = () =>
  requestClient.get<{ items: ExternalServer[]; total: number }>(
    `${root}/external-servers`,
  );

export const createExternalServer = (data: {
  description?: string;
  headers?: Record<string, string>;
  name: string;
  slug: string;
  transport?: string;
  url: string;
}) =>
  requestClient.post<ExternalServer>(`${root}/external-servers`, data);

export const updateExternalServer = (
  id: string,
  data: {
    description?: string;
    enabled?: boolean;
    headers?: Record<string, string>;
    name?: string;
    transport?: string;
    url?: string;
  },
) =>
  requestClient.request<ExternalServer>(
    `${root}/external-servers/${id}`,
    { data, method: 'PATCH' },
  );

export const deleteExternalServer = (id: string) =>
  requestClient.delete<{ deleted: boolean; id: string }>(
    `${root}/external-servers/${id}`,
  );
