<script setup lang="ts">
import type { HubRequest, HubServer } from '../../api';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { computed, onMounted, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { message } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';

import {
  buildToolOptions,
  decideRequest,
  formatDateTime,
  getAdminRequests,
  getCatalog,
  requestStatusMeta,
  toolLabel,
  toolTitle,
} from '../../api';
import StatusDot from '../../components/status-dot.vue';
import ToolPicker from '../../components/tool-picker.vue';

defineOptions({ name: 'McpHubApprovals' });

const servers = ref<HubServer[]>([]);
const decision = ref<HubRequest | null>(null);
const detail = ref<HubRequest | null>(null);
const approved = ref<string[]>([]);

const decisionOptions = computed(() => {
  const row = decision.value;
  if (!row) return [];
  return buildToolOptions(
    servers.value,
    (tool, server) =>
      row.tool_ids.includes(tool.id) &&
      !row.granted_tool_ids.includes(tool.id) &&
      tool.enabled &&
      server.enabled,
  );
});

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: [
      { slots: { default: 'status' }, title: '状态', width: 104 },
      { slots: { default: 'applicant' }, title: '申请人', width: 200 },
      { slots: { default: 'tools' }, title: '申请工具', minWidth: 200 },
      { field: 'note', minWidth: 140, showOverflow: 'tooltip', title: '理由' },
      {
        field: 'created_time',
        formatter: ({ cellValue }) => formatDateTime(cellValue),
        title: '申请时间',
        width: 168,
      },
      { fixed: 'right', slots: { default: 'actions' }, title: '操作', width: 88 },
    ],
    height: '100%',
    proxyConfig: {
      ajax: {
        query: async ({ page }) => {
          const result = await getAdminRequests(page.currentPage, page.pageSize);
          return { items: result.items, total: result.total };
        },
      },
    },
    rowConfig: { isHover: true, keyField: 'id' },
    toolbarConfig: { custom: true, refresh: true, zoom: true },
  } as VxeTableGridOptions<HubRequest>,
});

const [DecisionModal, decisionModalApi] = useVbenModal({
  class: 'w-[min(720px,94vw)]',
  title: '处理申请',
  async onConfirm() {
    if (!decision.value) return;
    decisionModalApi.lock();
    try {
      const result = await decideRequest(decision.value.id, approved.value);
      message.success(`处理结果：${requestStatusMeta[result.status].label}`);
      await decisionModalApi.close();
      decision.value = null;
      await gridApi.query();
    } finally {
      decisionModalApi.unlock();
    }
  },
});

function openDecision(row: HubRequest) {
  decision.value = row;
  approved.value = decisionOptions.value.map((tool) => tool.id);
  decisionModalApi.open();
}

onMounted(async () => {
  try {
    const catalog = await getCatalog();
    servers.value = catalog.servers;
    await gridApi.query();
  } catch {
    message.error('申请记录加载失败，请刷新页面');
  }
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-4">
    <p class="text-sm text-muted-foreground">
      勾选本次实际批准的项；全部不选即拒绝本次申请，不会自动撤销此前已生效的授权。
    </p>

    <div class="min-h-0 flex-1">
      <Grid>
        <template #status="{ row }">
          <StatusDot
            :label="requestStatusMeta[row.status].label"
            :tone="requestStatusMeta[row.status].tone"
          />
        </template>
        <template #applicant="{ row }">
          <div class="font-medium">
            {{ row.applicant?.nickname || `用户 ${row.user_id}` }}
          </div>
          <div class="font-mono text-xs tabular-nums text-muted-foreground">
            {{ row.applicant?.ad_account || '—' }}
            <span v-if="row.applicant?.id"> · ID {{ row.applicant.id }}</span>
          </div>
        </template>
        <template #tools="{ row }">
          <div class="flex flex-wrap gap-x-3 gap-y-1">
            <span
              v-for="id in row.tool_ids.slice(0, 2)"
              :key="id"
              class="font-mono text-xs text-muted-foreground"
            >
              {{ toolTitle(servers, id) }}
            </span>
            <span v-if="row.tool_ids.length > 2" class="text-xs text-muted-foreground">
              +{{ row.tool_ids.length - 2 }}
            </span>
          </div>
        </template>
        <template #actions="{ row }">
          <div class="flex justify-end gap-1">
            <a-button size="small" type="link" @click="detail = row">
              详情
            </a-button>
            <a-button
              v-if="
                !row.decided_by &&
                (row.status === 'pending' || row.status === 'partial')
              "
              size="small"
              type="link"
              @click="openDecision(row)"
            >
              处理
            </a-button>
          </div>
        </template>
      </Grid>
    </div>
  </div>

  <DecisionModal>
    <div v-if="decision" class="space-y-4">
      <p class="text-sm text-muted-foreground">
        申请人 ID <span class="font-mono tabular-nums">{{ decision.user_id }}</span>
      </p>
      <ToolPicker
        v-model="approved"
        empty-text="该申请没有可再授予的工具"
        :tools="decisionOptions"
      />
    </div>
  </DecisionModal>

  <a-modal
    :footer="null"
    :open="!!detail"
    title="申请详情"
    @cancel="detail = null"
  >
    <div v-if="detail" class="space-y-4">
      <div class="flex flex-wrap items-center gap-4">
        <StatusDot
          :label="requestStatusMeta[detail.status].label"
          :tone="requestStatusMeta[detail.status].tone"
        />
        <span class="text-xs text-muted-foreground">
          提交于
          <span class="font-mono tabular-nums">{{
            formatDateTime(detail.created_time)
          }}</span>
        </span>
      </div>
      <p v-if="detail.note" class="text-sm text-muted-foreground">
        理由：{{ detail.note }}
      </p>
      <ul class="space-y-1">
        <li
          v-for="id in detail.tool_ids"
          :key="id"
          class="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-sm"
        >
          <span class="min-w-0 truncate">{{ toolLabel(servers, id) }}</span>
          <StatusDot
            :label="detail.granted_tool_ids.includes(id) ? '已授予' : '未授予'"
            :tone="detail.granted_tool_ids.includes(id) ? 'good' : 'off'"
          />
        </li>
      </ul>
    </div>
  </a-modal>
</template>
