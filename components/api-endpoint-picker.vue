<script setup lang="ts">
import type { ApiModule, EndpointPickerMode } from '../api';

import { computed, ref } from 'vue';

import {
  endpointParamNames,
  endpointSelectableReason,
  filterEndpointsByKeyword,
  selectAllInGroup,
} from '../api';
import StatusDot from './status-dot.vue';

/**
 * 平台 API 的端点选择器。
 *
 * 与 tool-picker 同款交互（搜索 / 全选 / 清空 / 逐行禁用），
 * 换的是数据源：行从「工具」换成「HTTP 端点」，并按模块分组展示。
 * 规则（哪些行能勾、勾了算不算数）在 api/api-endpoints.ts 里，纯函数，有单测。
 */
const props = withDefaults(
  defineProps<{
    emptyText?: string;
    height?: number;
    mode: EndpointPickerMode;
    modules: ApiModule[];
  }>(),
  { emptyText: '没有可选择的端点', height: 220 },
);

const selected = defineModel<string[]>({ required: true });

const keyword = ref('');

const groups = computed(() =>
  props.modules
    .map((module) => ({
      endpoints: filterEndpointsByKeyword(module.endpoints, keyword.value),
      tag: module.tag,
    }))
    .filter((module) => module.endpoints.length > 0),
);

const visibleEndpoints = computed(() =>
  groups.value.flatMap((module) => module.endpoints),
);

/** 不可选的端点 → 原因。表格给的是宽泛的 record，按 id 取，不做形状断言。 */
const reasonMap = computed(() => {
  const map = new Map<string, string>();
  for (const module of props.modules) {
    for (const endpoint of module.endpoints) {
      const reason = endpointSelectableReason(endpoint, props.mode);
      if (reason) map.set(endpoint.id, reason);
    }
  }
  return map;
});

const columns = [
  { key: 'method', title: '方法', width: 76 },
  { key: 'path', title: '路径', width: 220 },
  { dataIndex: 'summary', ellipsis: true, key: 'summary', title: '摘要' },
  { key: 'status', title: '状态', width: 92 },
];

function rowSelection(module: ApiModule) {
  const ids = new Set(module.endpoints.map((endpoint) => endpoint.id));
  return {
    getCheckboxProps: (record: Record<string, any>) => ({
      disabled: reasonMap.value.has(String(record.id)),
    }),
    onChange: (keys: (number | string)[]) => {
      // 每一组各管各的：本组的勾选替换本组，其余组保持不变
      selected.value = [
        ...selected.value.filter((id) => !ids.has(id)),
        ...keys.map(String),
      ];
    },
    selectedRowKeys: selected.value.filter((id) => ids.has(id)),
  };
}

function selectAll() {
  selected.value = selectAllInGroup(
    selected.value,
    visibleEndpoints.value,
    props.mode,
  );
}

function clearCurrent() {
  const ids = new Set(visibleEndpoints.value.map((endpoint) => endpoint.id));
  selected.value = selected.value.filter((id) => !ids.has(id));
}
</script>

<template>
  <div class="space-y-2">
    <div class="flex flex-wrap items-center gap-2">
      <a-input-search
        v-model:value="keyword"
        allow-clear
        class="min-w-0 flex-1"
        placeholder="搜索路径 / 摘要 / 描述"
      />
      <a-button size="small" @click="selectAll">全选当前</a-button>
      <a-button size="small" @click="clearCurrent">清空当前</a-button>
      <span class="font-mono text-xs tabular-nums text-muted-foreground">
        已选 {{ selected.length }} / {{ visibleEndpoints.length }}
      </span>
    </div>

    <p v-if="visibleEndpoints.length === 0" class="text-sm text-muted-foreground">
      {{ emptyText }}
    </p>

    <div v-else class="space-y-3">
      <div v-for="module in groups" :key="module.tag" class="space-y-1">
        <div class="flex items-center gap-2">
          <span class="font-mono text-xs text-foreground">{{ module.tag }}</span>
          <span class="font-mono text-xs tabular-nums text-muted-foreground">
            {{ module.endpoints.length }}
          </span>
        </div>
        <a-table
          :columns="columns"
          :data-source="module.endpoints"
          :pagination="false"
          :row-selection="rowSelection(module)"
          :scroll="{ y: height }"
          size="small"
          row-key="id"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'method'">
              <span class="font-mono text-xs uppercase">
                {{ record.method }}
              </span>
            </template>
            <template v-else-if="column.key === 'path'">
              <span class="font-mono text-xs">{{ record.path }}</span>
              <p
                v-if="endpointParamNames(record.input_schema).length > 0"
                class="font-mono text-xs text-muted-foreground"
              >
                参数：
                {{ endpointParamNames(record.input_schema).join('、') }}
              </p>
            </template>
            <template v-else-if="column.key === 'status'">
              <StatusDot
                :label="reasonMap.get(record.id) ?? '可选'"
                :tone="reasonMap.has(record.id) ? 'off' : 'good'"
              />
            </template>
          </template>
        </a-table>
      </div>
    </div>
  </div>
</template>
