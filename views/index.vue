<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

import { Page } from '@vben/common-ui';

import { getMetadata } from '../api';
import ApiKeysPanel from './api-keys.vue';
import CatalogPanel from './catalog.vue';
import KeysPanel from './keys.vue';
import RequestsPanel from './requests.vue';

defineOptions({ name: 'McpHub' });

/**
 * 用户面外壳：「服务目录 / 我的申请 / 我的 Keys / API Keys」四个标签。
 * 管理面（申请审批 / 用户授权）与 MCP服务器登记一样走侧边栏菜单
 * （sys:mcphub:manage），用户面里不放任何管理入口——两面彻底分开。
 * canManage 只决定目录页里的服务启停与工具配置列。
 * ?tab=requests / ?tab=keys / ?tab=api-keys 可深链到某个面板。
 */
const TABS = new Set(['api-keys', 'catalog', 'keys', 'requests']);

const route = useRoute();
const activeTab = ref(
  TABS.has(String(route.query.tab)) ? String(route.query.tab) : 'catalog',
);
const canManage = ref(false);

// 已经在页面上时切 ?tab= 也要跟着换面板（接入信息里的「去我的 Keys 建一把」靠这条）
watch(
  () => route.query.tab,
  (tab) => {
    if (typeof tab === 'string' && TABS.has(tab)) activeTab.value = tab;
  },
);

onMounted(async () => {
  try {
    const meta = await getMetadata();
    canManage.value = meta.can_manage;
  } catch {
    // 权限以后端为准：取不到就不显示服务启停与工具配置，三个用户页仍可正常使用
  }
});
</script>

<template>
  <Page auto-content-height>
    <div
      class="mcphub-workspace flex h-full min-h-0 min-w-0 flex-col gap-4 rounded-[var(--radius)] bg-card p-4"
    >
      <header class="flex flex-wrap items-end justify-between gap-3">
        <div class="min-w-0">
          <h1 class="text-lg font-medium text-foreground">MCP Hub</h1>
          <p class="mt-1 text-sm text-muted-foreground">
            登记好的 MCP 服务器在这里列出；申请工具权限，创建限定范围的
            Bearer Key，贴进你的 MCP 客户端即可调用。
          </p>
        </div>
      </header>

      <a-tabs v-model:active-key="activeTab" class="mcphub-tabs h-full min-h-0 flex-1">
        <a-tab-pane key="catalog" tab="服务目录">
          <CatalogPanel :can-manage="canManage" />
        </a-tab-pane>
        <a-tab-pane key="requests" tab="我的申请">
          <RequestsPanel />
        </a-tab-pane>
        <a-tab-pane key="keys" tab="我的 Keys">
          <KeysPanel />
        </a-tab-pane>
        <a-tab-pane key="api-keys" tab="API Keys">
          <ApiKeysPanel />
        </a-tab-pane>
      </a-tabs>
    </div>
  </Page>
</template>

<style scoped>
/* antdv 的 tab 内容默认按内容高度收缩，不填满 content-holder：
 * 实测 486px 的容器只给到 308px，表格因此只剩两行。
 * 与千问成员页同一套修法——强制 content / tabpane 的高度为 100%。
 * 各面板内部自己管滚动（vxe 表格、overflow-auto 列表），所以这里裁掉外层滚动，
 * 避免出现双层滚动条。 */
.mcphub-workspace
  :deep(.mcphub-tabs > .ant-tabs-content-holder > .ant-tabs-content) {
  height: 100%;
}

.mcphub-workspace
  :deep(
    .mcphub-tabs > .ant-tabs-content-holder > .ant-tabs-content > .ant-tabs-tabpane
  ) {
  height: 100%;
  overflow: hidden;
}
</style>
