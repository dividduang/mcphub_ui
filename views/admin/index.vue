<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';

import ApiApprovalsPanel from './api-approvals.vue';
import ApiGrantsPanel from './api-grants.vue';
import ApprovalsPanel from './approvals.vue';
import GrantsPanel from './grants.vue';

defineOptions({ name: 'McpHubAdmin' });

/**
 * 管理面外壳。与用户面彻底分开：
 * 这里只有「替别人做事」的动作——审批申请、直接授予 / 撤销、登记 MCP 服务器。
 * 用户自助的三个页面不在这里出现，管理页也不承担任何自助功能。
 * 前两组是 MCP 侧的工具，后两组是平台 API 的端点——两套审批 / 授权各管各的。
 * ?tab=approvals / ?tab=grants / ?tab=api-approvals / ?tab=api-grants 可深链到某个面板
 * （query → activeTab 单向同步；页内切 tab 不写回 query）。
 */
const TABS = new Set([
  'api-approvals',
  'api-grants',
  'approvals',
  'grants',
]);

const route = useRoute();
const router = useRouter();
const activeTab = ref(
  TABS.has(String(route.query.tab)) ? String(route.query.tab) : 'approvals',
);

// 与用户面 index.vue 同一套修法：已经在页面上时切 ?tab= 也要跟着换面板
watch(
  () => route.query.tab,
  (tab) => {
    if (typeof tab === 'string' && TABS.has(tab)) activeTab.value = tab;
  },
);
</script>

<template>
  <Page auto-content-height>
    <div
      class="mcphub-workspace flex h-full min-h-0 min-w-0 flex-col gap-4 rounded-[var(--radius)] bg-card p-4"
    >
      <header class="flex flex-wrap items-end justify-between gap-3">
        <div class="min-w-0">
          <h1 class="text-lg font-medium text-foreground">MCP Hub 管理后台</h1>
          <p class="mt-1 text-sm text-muted-foreground">
            审批工具申请，或直接授予 / 撤销某个用户的工具权限。
          </p>
        </div>
        <a-button
          size="small"
          type="link"
          @click="router.push('/plugins/mcphub')"
        >
          返回用户页面
        </a-button>
      </header>

      <a-tabs v-model:active-key="activeTab" class="mcphub-tabs h-full min-h-0 flex-1">
        <a-tab-pane key="approvals" tab="申请审批">
          <ApprovalsPanel />
        </a-tab-pane>
        <a-tab-pane key="grants" tab="用户授权">
          <GrantsPanel />
        </a-tab-pane>
        <a-tab-pane key="api-approvals" tab="API 审批">
          <ApiApprovalsPanel />
        </a-tab-pane>
        <a-tab-pane key="api-grants" tab="API 授权">
          <ApiGrantsPanel />
        </a-tab-pane>
      </a-tabs>
    </div>
  </Page>
</template>

<style scoped>
/* 与用户面同一套修法：antdv 的 tab 内容默认按内容高度收缩，不填满
 * content-holder，表格会被压到只剩几行。强制 content / tabpane 高度 100%。 */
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
