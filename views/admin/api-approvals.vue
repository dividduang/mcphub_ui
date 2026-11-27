<script setup lang="ts">
import type { ApiModule, ApiRequestRow } from '../../api';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { computed, onMounted, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { message } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';

import {
  decideApiRequest,
  endpointLabel,
  formatDateTime,
  getAdminApiRequests,
  getApiCatalog,
  requestStatusMeta,
} from '../../api';
import ApiEndpointPicker from '../../components/api-endpoint-picker.vue';
import StatusDot from '../../components/status-dot.vue';

defineOptions({ name: 'McpHubApiApprovals' });

/**
 * 平台 API 的申请审批：与工具侧那套同形，只是批准的是端点。
 * 全不选即拒绝本次申请，不会自动撤销此前已生效的授权。
 */
const modules = ref<ApiModule[]>([]);
const decision = ref<ApiRequestRow | null>(null);
const detail = ref<ApiRequestRow | null>(null);
const approved = ref<string[]>([]);

const endpointMap = computed(() => {
  const map = new Map<string, { label: string; tag: string }>();
  for (const module of modules.value) {
    for (const endpoint of module.endpoints) {
      map.set(endpoint.id, {
        label: endpointLabel(endpoint),
        tag: module.tag,
      });
    }
  }
  return map;
});

/** 本次可以批准的端点 = 申请里要的 ∩ 还没授予的 ∩ 仍启用的。 */
const decisionOptions = computed(() => {
  const row = decision.value;
  if (!row) return [];
  const granted = new Set(row.granted_endpoint_ids);
  return modules.value
    .map((module) => ({
      endpoints: module.endpoints.filter(
        (endpoint) =>
          row.endpoint_ids.includes(endpoint.id) &&
          !granted.has(endpoint.id) &&
          endpoint.enabled,
      ),
      tag: module.tag,
    }))
    .filter((module) => module.endpoints.length > 0);
});

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: [
      { slots: { default: 'status' }, title: '状态', width: 104 },
      { slots: { default: 'applicant' }, title: '申请人', width: 200 },
      { slots: { default: 'endpoints' }, title: '申请端点', minWidth: 220 },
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
          const result = await getAdminApiRequests(
            page.currentPage,
            page.pageSize,
          );
          return { items: result.items, total: result.total };
        },
      },
    },
    rowConfig: { isHover: true, keyField: 'id' },
    toolbarConfig: { custom: true, refresh: true, zoom: true },
  } as VxeTableGridOptions<ApiRequestRow>,
});

const [DecisionModal, decisionModalApi] = useVbenModal({
  class: 'w-[min(760px,94vw)]',
  title: '处理 API 申请',
  async onConfirm() {
    if (!decision.value) return;
    decisionModalApi.lock();
    try {
      const result = await decideApiRequest(decision.value.id, approved.value);
      message.success(`处理结果：${requestStatusMeta[result.status].label}`);
      await decisionModalApi.close();
      decision.value = null;
      await gridApi.query();
    } finally {
      decisionModalApi.unlock();
    }
  },
});

function openDecision(row: ApiRequestRow) {
  decision.value = row;
  approved.value = decisionOptions.value
    .flatMap((module) => module.endpoints)
    .map((endpoint) => endpoint.id);
  decisionModalApi.open();
}

onMounted(async () => {
  try {
    const catalog = await getApiCatalog();
    modules.value = catalog.modules;
    await gridApi.query();
  } catch {
    message.error('申请记录加载失败，请刷新页面');
  }
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-4">
    <p class="text-sm text-muted-foreground">
      勾选本次实际批准的端点；全部不选即拒绝本次申请，不会自动撤销此前已生效的授权。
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
        <template #endpoints="{ row }">
          <div class="flex flex-wrap gap-x-3 gap-y-1">
            <span
              v-for="id in row.endpoint_ids.slice(0, 2)"
              :key="id"
              class="font-mono text-xs text-muted-foreground"
            >
              {{ endpointMap.get(id)?.label ?? id }}
            </span>
            <span
              v-if="row.endpoint_ids.length > 2"
              class="text-xs text-muted-foreground"
            >
              +{{ row.endpoint_ids.length - 2 }}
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
        申请人 ID
        <span class="font-mono tabular-nums">{{ decision.user_id }}</span>
      </p>
      <ApiEndpointPicker
        v-model="approved"
        empty-text="该申请没有可再授予的端点"
        mode="grant"
        :modules="decisionOptions"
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
          v-for="id in detail.endpoint_ids"
          :key="id"
          class="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-sm"
        >
          <span class="min-w-0 truncate font-mono text-xs">
            {{ endpointMap.get(id)?.label ?? id }}
          </span>
          <StatusDot
            :label="detail.granted_endpoint_ids.includes(id) ? '已授予' : '未授予'"
            :tone="detail.granted_endpoint_ids.includes(id) ? 'good' : 'off'"
          />
        </li>
      </ul>
    </div>
  </a-modal>
</template>
