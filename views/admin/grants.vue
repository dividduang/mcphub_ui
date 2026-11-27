<script setup lang="ts">
import type { DirectoryUser, HubGrant, HubServer, UserProfile } from '../../api';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { computed, onMounted, ref, watch } from 'vue';

import { confirm } from '@vben/common-ui';

import { message } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';

import {
  buildToolOptions,
  formatDateTime,
  getAdminGrants,
  getCatalog,
  grantTools,
  resolveGrantUser,
  revokeGrant,
  searchDirectory,
  toolLabel,
} from '../../api';
import StatusDot from '../../components/status-dot.vue';
import ToolPicker from '../../components/tool-picker.vue';

defineOptions({ name: 'McpHubGrants' });

const servers = ref<HubServer[]>([]);
const grants = ref<HubGrant[]>([]);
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

const grantOptions = computed(() =>
  buildToolOptions(
    servers.value,
    (tool, server) => server.enabled && tool.enabled,
  ),
);

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: [
      { slots: { default: 'tool' }, title: '工具', minWidth: 260 },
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
    emptyText: '该用户暂无工具授权记录',
    height: '100%',
    pagerConfig: { enabled: false },
    rowConfig: { isHover: true, keyField: 'id' },
    toolbarConfig: { custom: true, refresh: false },
  } as VxeTableGridOptions<HubGrant>,
});

async function searchUsers(keyword: string) {
  searching.value = true;
  try {
    directory.value = await searchDirectory(keyword.trim());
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
    const result = await getAdminGrants(userId);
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
  const user = await resolveGrantUser(username);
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
    message.warning('请选择要授予的工具');
    return;
  }
  const target = profile.value
    ? `${profile.value.nickname}（${profile.value.ad_account}）`
    : selectedUser.value;
  try {
    await confirm({
      content: `确认向 ${target} 授予所选的 ${scope.value.length} 个工具？`,
      title: '授予工具',
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    grants.value = await grantTools(selectedUser.value, scope.value);
    scope.value = [];
    message.success('工具授权已生效');
    gridApi.setGridOptions({ data: grants.value });
  } finally {
    busy.value = false;
  }
}

async function revoke(row: HubGrant) {
  try {
    await confirm({
      content:
        '撤销后该用户所有 Key 都失去此工具，需重新授予并新建 Key 才能恢复。',
      title: '撤销工具授权',
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await revokeGrant(row.id);
    message.success('工具授权已撤销');
    await loadGrants();
  } finally {
    busy.value = false;
  }
}

watch(selectedUser, loadGrants);

onMounted(async () => {
  try {
    const catalog = await getCatalog();
    servers.value = catalog.servers;
  } catch {
    message.error('服务目录加载失败，请刷新页面');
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
        <ToolPicker v-model="scope" :tools="grantOptions" />
        <div class="mt-3 flex justify-end">
          <a-button :disabled="busy" type="primary" @click="grantSelected">
            授予所选工具
          </a-button>
        </div>
      </section>

      <section class="flex min-h-0 flex-1 flex-col">
        <p class="mb-2 text-xs text-muted-foreground">已有授权</p>
        <div class="min-h-0 flex-1">
          <Grid>
            <template #tool="{ row }">
              {{ toolLabel(servers, row.tool_id) }}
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

    <a-empty v-else description="先搜索并选择用户，再管理其工具授权" />
  </div>
</template>
