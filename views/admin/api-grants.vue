<script setup lang="ts">
import type { ApiGrantRow, ApiModule, DirectoryUser, UserProfile } from '../../api';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { computed, onMounted, ref, watch } from 'vue';

import { confirm } from '@vben/common-ui';

import { message } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';

import {
  endpointLabel,
  formatDateTime,
  getAdminApiGrants,
  getApiCatalog,
  grantApiEndpoints,
  resolveApiGrantUser,
  revokeApiGrant,
  searchApiDirectory,
} from '../../api';
import ApiEndpointPicker from '../../components/api-endpoint-picker.vue';
import StatusDot from '../../components/status-dot.vue';

defineOptions({ name: 'McpHubApiGrants' });

/**
 * 平台 API 的直接授权：给某个用户开一批端点。
 * 与工具侧的「用户授权」同形——查人、直授、撤销三步。
 */
const modules = ref<ApiModule[]>([]);
const grants = ref<ApiGrantRow[]>([]);
const selectedAccount = ref<string>();
const selectedUser = ref<string>();
const profile = ref<null | UserProfile>(null);
const directory = ref<DirectoryUser[]>([]);
const searching = ref(false);
const scope = ref<string[]>([]);
const busy = ref(false);
const ldapAccount = ref('');
const resolving = ref(false);

const userOptions = computed(() =>
  directory.value.map((item) => ({
    label: `${item.nickname}（${item.username}${item.dept ? ` / ${item.dept}` : ''}）`,
    value: item.username,
  })),
);

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: [
      { slots: { default: 'endpoint' }, title: '端点', minWidth: 280 },
      { field: 'source', title: '来源', width: 120 },
      {
        field: 'created_time',
        formatter: ({ cellValue }) => formatDateTime(cellValue),
        title: '授予时间',
        width: 168,
      },
      { slots: { default: 'state' }, title: '状态', width: 104 },
      { fixed: 'right', slots: { default: 'actions' }, title: '操作', width: 88 },
    ],
    data: [],
    emptyText: '该用户暂无 API 端点授权记录',
    height: '100%',
    pagerConfig: { enabled: false },
    rowConfig: { isHover: true, keyField: 'id' },
    toolbarConfig: { custom: true, refresh: false },
  } as VxeTableGridOptions<ApiGrantRow>,
});

async function searchUsers(keyword: string) {
  searching.value = true;
  try {
    directory.value = await searchApiDirectory(keyword.trim());
  } catch {
    directory.value = [];
  } finally {
    searching.value = false;
  }
}

async function loadGrants() {
  const userId = selectedUser.value;
  if (!userId) {
    grants.value = [];
    gridApi.setGridOptions({ data: [] });
    return;
  }
  try {
    const result = await getAdminApiGrants(userId);
    grants.value = result.items;
    if (result.user) profile.value = result.user;
    gridApi.setGridOptions({ data: grants.value });
  } catch {
    message.error('授权记录加载失败，请重试');
    grants.value = [];
    gridApi.setGridOptions({ data: [] });
  }
}

async function pickUser(username: string) {
  if (!username) {
    selectedUser.value = undefined;
    profile.value = null;
    return;
  }
  const dept =
    directory.value.find((item) => item.username === username)?.dept ?? '';
  const user = await resolveApiGrantUser(username);
  selectedUser.value = String(user.id);
  profile.value = {
    ad_account: user.username,
    dept,
    email: user.email,
    id: user.id,
    nickname: user.nickname || user.username,
    username: user.username,
  };
  message.success(
    user.provisioned
      ? `已按 LDAP 建档：${user.nickname || user.username}`
      : `已选择：${user.nickname || user.username}`,
  );
}

function onSelectChange(value?: string) {
  selectedAccount.value = value;
  void pickUser(value ?? '');
}

async function resolveAccount() {
  const account = ldapAccount.value.trim();
  if (!account) {
    message.warning('请输入 AD 账号');
    return;
  }
  resolving.value = true;
  try {
    await pickUser(account);
    selectedAccount.value = account;
  } finally {
    resolving.value = false;
  }
}

async function grantSelected() {
  if (!selectedUser.value) {
    message.warning('请先选择用户');
    return;
  }
  if (scope.value.length === 0) {
    message.warning('请选择要授予的端点');
    return;
  }
  const target = profile.value
    ? `${profile.value.nickname}（${profile.value.ad_account}）`
    : selectedUser.value;
  try {
    await confirm({
      content: `确认向 ${target} 授予所选的 ${scope.value.length} 个端点？`,
      title: '授予 API 端点',
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await grantApiEndpoints(selectedUser.value, scope.value);
    scope.value = [];
    message.success('API 端点授权已生效');
    // 直授接口只回授权行（不带端点摘要），重拉一次才能在表里显示 METHOD / 路径
    await loadGrants();
  } finally {
    busy.value = false;
  }
}

async function revoke(row: ApiGrantRow) {
  try {
    await confirm({
      content: '撤销后该用户所有 API Key 都失去此端点，需重新授予并新建 Key 才能恢复。',
      title: '撤销 API 端点授权',
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await revokeApiGrant(row.id);
    message.success('API 端点授权已撤销');
    await loadGrants();
  } finally {
    busy.value = false;
  }
}

watch(selectedUser, loadGrants);

onMounted(async () => {
  try {
    const catalog = await getApiCatalog();
    modules.value = catalog.modules;
  } catch {
    message.error('端点目录加载失败，请刷新页面');
  }
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-4 overflow-auto">
    <section>
      <p class="mb-2 text-xs text-muted-foreground">选择用户</p>
      <div class="flex flex-wrap items-center gap-2">
        <a-select
          v-model:value="selectedAccount"
          class="w-full max-w-md"
          :filter-option="false"
          :loading="searching"
          :options="userOptions"
          allow-clear
          not-found-content="输入姓名 / AD 账号 / 邮箱搜索"
          placeholder="搜索姓名 / AD 账号 / 邮箱"
          show-search
          @change="onSelectChange"
          @search="searchUsers"
        />
        <a-input
          v-model:value="ldapAccount"
          allow-clear
          class="max-w-xs"
          placeholder="AD 账号，如 zhangsan"
          @press-enter="resolveAccount"
        />
        <a-button :loading="resolving" @click="resolveAccount">
          按 LDAP 查找
        </a-button>
      </div>

      <div v-if="profile" class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span class="text-sm font-medium text-foreground">
          {{ profile.nickname }}
        </span>
        <span class="font-mono text-xs tabular-nums text-muted-foreground">
          AD {{ profile.ad_account || '—' }} · ID {{ profile.id }}
        </span>
        <span v-if="profile.dept" class="text-xs text-muted-foreground">
          {{ profile.dept }}
        </span>
        <span v-if="profile.email" class="text-xs text-muted-foreground">
          {{ profile.email }}
        </span>
      </div>
      <p class="mt-2 text-xs text-muted-foreground">
        目录里查不到的人（如新入职尚未同步），可直接用 AD 账号按 LDAP 建档。
      </p>
    </section>

    <template v-if="selectedUser">
      <section>
        <p class="mb-2 text-xs text-muted-foreground">直接授予</p>
        <ApiEndpointPicker v-model="scope" mode="grant" :modules="modules" />
        <div class="mt-3 flex justify-end">
          <a-button :disabled="busy" type="primary" @click="grantSelected">
            授予所选端点
          </a-button>
        </div>
      </section>

      <section class="flex min-h-0 flex-1 flex-col">
        <p class="mb-2 text-xs text-muted-foreground">已有授权</p>
        <div class="min-h-0 flex-1">
          <Grid>
            <template #endpoint="{ row }">
              <div class="font-mono text-xs">
                {{ row.endpoint ? endpointLabel(row.endpoint) : row.endpoint_id }}
              </div>
              <div class="text-xs text-muted-foreground">
                {{ row.endpoint?.tag ?? '' }}
              </div>
            </template>
            <template #state="{ row }">
              <StatusDot
                :label="row.active ? '已授权' : '已撤销'"
                :tone="row.active ? 'good' : 'off'"
              />
            </template>
            <template #actions="{ row }">
              <a-button
                v-if="row.active"
                danger
                :disabled="busy"
                size="small"
                type="link"
                @click="revoke(row)"
              >
                撤销
              </a-button>
            </template>
          </Grid>
        </div>
      </section>
    </template>

    <a-empty v-else description="先搜索并选择用户，再管理其 API 端点授权" />
  </div>
</template>
