<script setup lang="ts">
import type { ApiModule } from '../api';

import { computed, onMounted, ref } from 'vue';

import { confirm } from '@vben/common-ui';

import { message } from 'antdv-next';

import {
  clearGroupFromSelection,
  enabledMeta,
  endpointParamNames,
  endpointSelectableReason,
  filterEndpointsByKeyword,
  flagMeta,
  getApiCatalog,
  refreshApiCatalog,
  selectAllInGroup,
  submitApiRequest,
  updateApiEndpoint,
} from '../api';
import ApiEndpointPicker from '../components/api-endpoint-picker.vue';
import ApiUsageBlock from '../components/api-usage-block.vue';
import StatusDot from '../components/status-dot.vue';

defineOptions({ name: 'McpHubCatalogApi' });

/**
 * 平台 API 的端点目录。
 *
 * 与外部 MCP 服务目录同一副骨架：左边模块导航，右边端点表；
 * 差别是这里申请的是「HTTP 方法 + 路径」，批准后发一把 API Key（ak_xxx），
 * 调用时放在 X-Api-Key 头里。
 */
const props = defineProps<{ canManage?: boolean }>();

const modules = ref<ApiModule[]>([]);
const activeTag = ref('');
const keyword = ref('');
const catalogError = ref('');
const busy = ref(false);
const refreshing = ref(false);
const showUsage = ref(false);
const selectedIds = ref<string[]>([]);
const applyOpen = ref(false);
const applyScope = ref<string[]>([]);
const applyNote = ref('');

const activeModule = computed(() =>
  modules.value.find((module) => module.tag === activeTag.value),
);
const activeEndpoints = computed(() => activeModule.value?.endpoints ?? []);
const filtered = computed(() =>
  filterEndpointsByKeyword(activeEndpoints.value, keyword.value),
);
const totalCount = computed(() =>
  modules.value.reduce((sum, module) => sum + module.endpoints.length, 0),
);
/** 全站还有多少端点可申请（没授权、也没停用）。 */
const applyableCount = computed(() =>
  modules.value
    .flatMap((module) => module.endpoints)
    .filter((endpoint) => !endpointSelectableReason(endpoint, 'apply'))
    .length,
);
const usageExamples = computed(() =>
  activeEndpoints.value
    .slice(0, 3)
    .map((endpoint) => ({ method: endpoint.method, path: endpoint.path })),
);

// 列宽都给死值：不定宽的列在窄面板里会被挤成 0 宽（摘要只剩一个字），
// 给死宽度后放不下就横向滚动，不会塌陷。
const columns = computed(() => [
  { key: 'method', title: '方法', width: 72 },
  { key: 'path', title: '路径', width: 220 },
  { dataIndex: 'summary', ellipsis: true, key: 'summary', title: '摘要', width: 180 },
  { key: 'granted', title: '我的授权', width: 92 },
  { key: 'state', title: '状态', width: 80 },
  ...(props.canManage ? [{ key: 'admin', title: '管理', width: 76 }] : []),
  { key: 'actions', title: '操作', width: 84 },
]);

/** 申请场景下不可选的端点 → 原因（已授权 / 已停用）。表格给的是宽泛 record，按 id 取。 */
const applyReasonMap = computed(() => {
  const map = new Map<string, string>();
  for (const module of modules.value) {
    for (const endpoint of module.endpoints) {
      const reason = endpointSelectableReason(endpoint, 'apply');
      if (reason) map.set(endpoint.id, reason);
    }
  }
  return map;
});

/** 勾选只允许「没授权且启用」的端点——已授权的不用重复申请。 */
const rowSelection = computed(() => ({
  getCheckboxProps: (record: Record<string, any>) => ({
    disabled: applyReasonMap.value.has(String(record.id)),
  }),
  // 跨页保留：antdv 默认把不在当前页 dataSource 里的 key 从 onChange 里滤掉，
  // 不传这个 prop，翻页后再勾选会把上一页的勾选整体抹掉（且无任何提示）。
  preserveSelectedRowKeys: true,
  onChange: (keys: (number | string)[]) => {
    selectedIds.value = keys.map(String);
  },
  selectedRowKeys: selectedIds.value,
}));

async function reload() {
  try {
    const catalog = await getApiCatalog();
    catalogError.value = '';
    modules.value = catalog.modules;
    if (!modules.value.some((module) => module.tag === activeTag.value)) {
      activeTag.value = modules.value[0]?.tag ?? '';
    }
  } catch {
    catalogError.value = '端点目录加载失败，请重试';
  }
}

function selectModule(tag: string) {
  activeTag.value = tag;
}

/** 全选本组：把当前模块里可选的端点并进勾选。 */
function selectGroup() {
  selectedIds.value = selectAllInGroup(
    selectedIds.value,
    filtered.value,
    'apply',
  );
}

/** 清空本组：只清当前模块（当前搜索结果）的勾选。 */
function clearGroup() {
  selectedIds.value = clearGroupFromSelection(
    selectedIds.value,
    filtered.value,
  );
}

function openApply(preselect: string[] = []) {
  applyScope.value = preselect;
  applyNote.value = '';
  applyOpen.value = true;
}

/** 提交结果：approved 是自动通过全命中，partial 是批了一半。 */
function submitResultMessage(status: string) {
  if (status === 'approved') return '申请已自动授予';
  if (status === 'partial') return '部分端点已授予，其余待管理员处理';
  if (status === 'rejected') return '申请被拒绝';
  return '申请已提交，等待管理员处理';
}

async function submitApply() {
  if (applyScope.value.length === 0) {
    message.warning('请选择要申请的端点');
    return;
  }
  busy.value = true;
  try {
    const result = await submitApiRequest(
      applyScope.value,
      applyNote.value.trim() || undefined,
    );
    message.success(submitResultMessage(result.status));
    applyOpen.value = false;
    selectedIds.value = [];
    await reload();
  } finally {
    busy.value = false;
  }
}

async function refreshCatalog() {
  refreshing.value = true;
  try {
    await refreshApiCatalog();
    message.success('目录已重新同步');
    await reload();
  } catch {
    message.error('目录同步失败，请重试');
  } finally {
    refreshing.value = false;
  }
}

/** 表格给的是宽泛 record，按 id 回目录里取真正的端点行。 */
async function toggleEndpoint(id: string) {
  const endpoint = modules.value
    .flatMap((module) => module.endpoints)
    .find((item) => item.id === id);
  if (!endpoint) return;
  try {
    await confirm({
      content: endpoint.enabled
        ? '停用后该端点不再出现在目录里，已发出去的 API Key 也不再能调用它。'
        : '启用后该端点重新可申请；已有授权不受影响。',
      title: endpoint.enabled ? '停用端点' : '启用端点',
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await updateApiEndpoint(endpoint.id, !endpoint.enabled);
    message.success('端点状态已更新');
    await reload();
  } finally {
    busy.value = false;
  }
}

onMounted(reload);
</script>

<template>
  <div class="flex h-full min-h-0 gap-4">
    <aside class="flex w-52 shrink-0 flex-col gap-2 overflow-auto">
      <div class="flex items-center justify-between gap-2">
        <p class="text-xs text-muted-foreground">接口模块</p>
        <div v-if="activeEndpoints.length > 0" class="flex items-center gap-1">
          <a-button size="small" type="link" @click="selectGroup">
            全选本组
          </a-button>
          <a-button size="small" type="link" @click="clearGroup">
            清空
          </a-button>
        </div>
      </div>

      <p v-if="catalogError" class="text-sm text-destructive">
        {{ catalogError }}
        <a-button size="small" type="link" @click="reload()">重试</a-button>
      </p>
      <p v-else-if="modules.length === 0" class="text-sm text-muted-foreground">
        还没有可申请的接口。
      </p>
      <nav v-else class="flex flex-col gap-1">
        <button
          v-for="module in modules"
          :key="module.tag"
          class="flex h-8 items-center gap-2 rounded-md px-2 text-left transition-colors"
          :class="
            module.tag === activeTag
              ? 'bg-accent text-foreground'
              : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
          "
          type="button"
          @click="selectModule(module.tag)"
        >
          <span class="min-w-0 flex-1 truncate text-sm">{{ module.tag }}</span>
          <span class="font-mono text-xs tabular-nums text-muted-foreground">
            {{ module.endpoints.length }}
          </span>
        </button>
      </nav>
    </aside>

    <section class="flex min-h-0 flex-1 flex-col gap-3">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <span class="font-mono text-xs tabular-nums text-muted-foreground">
          {{ totalCount }} 个端点 · 已勾选 {{ selectedIds.length }} · 可申请
          {{ applyableCount }}
        </span>
        <div class="flex flex-wrap items-center gap-2">
          <a-button
            type="primary"
            :disabled="selectedIds.length === 0 || busy"
            @click="openApply(selectedIds)"
          >
            申请所选
          </a-button>
          <a-button
            v-if="props.canManage"
            :loading="refreshing"
            @click="refreshCatalog"
          >
            刷新目录
          </a-button>
          <a-button @click="showUsage = !showUsage">
            {{ showUsage ? '收起接入信息' : '展开接入信息' }}
          </a-button>
        </div>
      </header>

      <div
        v-if="showUsage"
        class="rounded-lg border border-border bg-card p-4"
      >
        <ApiUsageBlock :examples="usageExamples" />
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <a-input
          v-model:value="keyword"
          allow-clear
          class="w-56"
          placeholder="路径 / 摘要 / 描述"
        />
        <a-button @click="keyword = ''">重置</a-button>
        <span class="text-xs text-muted-foreground">
          勾选想申请的端点，再点「申请所选」；已授权的端点不用重复申请。
        </span>
      </div>

      <p v-if="!activeModule" class="text-sm text-muted-foreground">
        选择左侧模块查看端点。
      </p>
      <p
        v-else-if="activeEndpoints.length === 0"
        class="text-sm text-muted-foreground"
      >
        该模块暂无端点。
      </p>

      <div
        v-else
        class="min-h-0 flex-1 overflow-hidden rounded-lg border border-border"
      >
        <a-table
          :columns="columns"
          :data-source="filtered"
          :pagination="{ pageSize: 20, showSizeChanger: false, size: 'small' }"
          :row-selection="rowSelection"
          :scroll="{ y: 400 }"
          row-key="id"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'method'">
              <span class="font-mono text-xs uppercase">
                {{ record.method }}
              </span>
            </template>
            <template v-else-if="column.key === 'path'">
              <div class="font-mono text-xs">{{ record.path }}</div>
              <p
                v-if="endpointParamNames(record.input_schema).length > 0"
                class="font-mono text-xs text-muted-foreground"
              >
                参数：{{ endpointParamNames(record.input_schema).join('、') }}
              </p>
            </template>
            <template v-else-if="column.key === 'granted'">
              <StatusDot
                :label="flagMeta(record.granted, '已授权', '未授权').label"
                :tone="flagMeta(record.granted, '已授权', '未授权').tone"
              />
            </template>
            <template v-else-if="column.key === 'state'">
              <StatusDot
                :label="enabledMeta(record.enabled).label"
                :tone="enabledMeta(record.enabled).tone"
              />
            </template>
            <template v-else-if="column.key === 'admin'">
              <a-button
                size="small"
                type="link"
                :disabled="busy"
                @click="toggleEndpoint(record.id)"
              >
                {{ record.enabled ? '停用' : '启用' }}
              </a-button>
            </template>
            <template v-else-if="column.key === 'actions'">
              <a-button
                v-if="!record.granted && record.enabled"
                size="small"
                type="link"
                :disabled="busy"
                @click="openApply([record.id])"
              >
                申请
              </a-button>
            </template>
          </template>
        </a-table>
      </div>
    </section>

    <a-modal
      :confirm-loading="busy"
      :open="applyOpen"
      title="申请平台 API"
      width="760"
      @cancel="applyOpen = false"
      @ok="submitApply"
    >
      <div class="space-y-4">
        <p class="text-sm text-muted-foreground">
          勾选要申请的端点。审批通过后就能建 API Key，用 X-Api-Key
          头调用——提交申请不等于已经拿到权限。
        </p>
        <ApiEndpointPicker
          v-model="applyScope"
          empty-text="当前没有可申请的端点（都已授权或已停用）"
          mode="apply"
          :modules="modules"
        />
        <a-textarea
          v-model:value="applyNote"
          allow-clear
          :maxlength="500"
          placeholder="申请理由（选填）"
          :rows="2"
          show-count
        />
      </div>
    </a-modal>
  </div>
</template>
