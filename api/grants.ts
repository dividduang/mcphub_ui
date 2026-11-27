import type { DirectoryUser, HubGrant, UserProfile } from './types';

import { requestClient } from '#/api/request';

const root = '/api/v1/mcphub';

export interface GrantList {
  items: HubGrant[];
  user: null | UserProfile;
}

export const getGrants = () => requestClient.get<GrantList>(`${root}/grants`);

export const getAdminGrants = (user_id: string) =>
  requestClient.get<GrantList>(`${root}/admin/grants`, {
    params: { user_id },
  });

export const grantTools = (user_id: string, tool_ids: string[]) =>
  requestClient.post<HubGrant[]>(`${root}/grants`, { tool_ids, user_id });

export const revokeGrant = (id: string) =>
  requestClient.delete<{ active: false; id: string }>(`${root}/grants/${id}`);

export const searchDirectory = (keyword: string) =>
  requestClient.get<DirectoryUser[]>(`${root}/users`, {
    params: { keyword, limit: 20 },
  });

export interface ResolvedUser {
  email: string;
  id: number;
  nickname: string;
  provisioned: boolean;
  username: string;
}

export const resolveGrantUser = (account: string) =>
  requestClient.post<ResolvedUser>(`${root}/users/resolve`, { account });
