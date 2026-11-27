<script setup lang="ts">
import { ref } from 'vue';

import CatalogApiPanel from './catalog-api.vue';
import CatalogExternalPanel from './catalog-external.vue';

defineOptions({ name: 'McpHubCatalog' });

/**
 * 服务目录页：两个 tab。
 *
 * 「外部 MCP 服务」是 MCP 侧的服务目录（内容与行为原样搬过来，未做任何改动）；
 * 「平台 API」是 FBA 自己的 REST 端点目录——同一套「申请 → 审批 → 授权 → 建 Key」
 * 流程的另一副面孔，调用时带 X-Api-Key 头而不是 MCP 的 Bearer Key。
 */
const props = defineProps<{ canManage?: boolean }>();

const activeTab = ref('external');
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-3">
    <a-tabs
      v-model:active-key="activeTab"
      class="mcphub-tabs h-full min-h-0 flex-1"
    >
      <a-tab-pane key="external" tab="外部 MCP 服务">
        <CatalogExternalPanel :can-manage="props.canManage" />
      </a-tab-pane>
      <a-tab-pane key="api" tab="平台 API">
        <CatalogApiPanel :can-manage="props.canManage" />
      </a-tab-pane>
    </a-tabs>
  </div>
</template>
