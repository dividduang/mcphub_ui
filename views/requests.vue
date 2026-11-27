<script setup lang="ts">
import type { HubRequest, HubServer } from '../api';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { onMounted, ref } from 'vue';

import { message } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';

import {
  formatDateTime,
  getCatalog,
  getRequests,
  requestStatusMeta,
  toolLabel,
  toolTitle,
} from '../api';
import StatusDot from '../components/status-dot.vue';

defineOptions({ name: 'McpHubRequests' });

const servers = ref<HubServer[]>([]);
const detail = ref<HubRequest | null>(null);

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: [
      { slots: { default: 'status' }, title: '状态', width: 104 },
      { slots: { default: 'tools' }, title: '申请工具', minWidth: 220 },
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
          const result = await getRequests(page.currentPage, page.pageSize);
          return { items: result.items, total: result.total };
        },
      },
    },
    rowConfig: { isHover: true, keyField: 'id' },
    toolbarConfig: { custom: true, refresh: true, zoom: true },
  } as VxeTableGridOptions<HubRequest>,
});

async function reload() {
  try {
    const catalog = await getCatalog();
    servers.value = catalog.servers;
    await gridApi.query();
  } catch {
    message.error('申请记录加载失败，请重试');
  }
}

onMounted(reload);
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-4">
    <!--
      这一页只做「我提交过的申请」的历史清单，不提供申请入口：
      服务目录里已经有行内「申请」（预勾选单个）和表头「申请工具」（批量多选），
      在这里再放一个同样的弹窗只是重复。
      后端 /requests 只按登录身份返回本人记录；管理视角是独立的 /admin/requests 路径。
    -->
    <header>
      <p class="text-sm text-muted-foreground">只显示你本人提交的申请。</p>
    </header>

    <div class="min-h-0 flex-1">
      <Grid>
        <template #status="{ row }">
          <StatusDot
            :label="requestStatusMeta[row.status].label"
            :tone="requestStatusMeta[row.status].tone"
          />
        </template>
        <template #tools="{ row }">
          <div class="flex flex-wrap gap-1">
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
          <a-button size="small" type="link" @click="detail = row">详情</a-button>
        </template>
      </Grid>
    </div>
  </div>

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
