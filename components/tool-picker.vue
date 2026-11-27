<script setup lang="ts">
import type { ToolOption } from '../api';

import { computed, ref } from 'vue';

import StatusDot from './status-dot.vue';

const props = withDefaults(
  defineProps<{
    disabled?: boolean;
    emptyText?: string;
    height?: number;
    tools: ToolOption[];
  }>(),
  { emptyText: '没有可选择的工具', height: 300 },
);

const selected = defineModel<string[]>({ required: true });
const keyword = ref('');

const filtered = computed(() => {
  const text = keyword.value.trim().toLowerCase();
  if (!text) return props.tools;
  return props.tools.filter(
    (tool) =>
      tool.label.toLowerCase().includes(text) ||
      tool.description.toLowerCase().includes(text) ||
      tool.server.toLowerCase().includes(text),
  );
});

const columns = [
  { key: 'tool', title: '工具', width: 280 },
  { dataIndex: 'description', key: 'description', title: '描述' },
  { key: 'status', title: '状态', width: 110 },
];

const rowSelection = computed(() => ({
  getCheckboxProps: (record: Record<string, any>) => ({
    disabled: props.disabled || Boolean(record.disabled),
  }),
  onChange: (keys: (number | string)[]) => {
    selected.value = keys.map(String);
  },
  selectedRowKeys: selected.value,
}));

function selectAll() {
  const ids = filtered.value
    .filter((tool) => !tool.disabled)
    .map((tool) => tool.id);
  selected.value = [...new Set([...selected.value, ...ids])];
}

function clearCurrent() {
  const visible = new Set(filtered.value.map((tool) => tool.id));
  selected.value = selected.value.filter((id) => !visible.has(id));
}
</script>

<template>
  <div class="space-y-2">
    <div class="flex flex-wrap items-center gap-2">
      <a-input-search
        v-model:value="keyword"
        allow-clear
        class="min-w-0 flex-1"
        :disabled="disabled"
        placeholder="搜索工具"
      />
      <a-button :disabled="disabled" size="small" @click="selectAll">
        全选当前
      </a-button>
      <a-button :disabled="disabled" size="small" @click="clearCurrent">
        清空当前
      </a-button>
      <span class="font-mono text-xs tabular-nums text-muted-foreground">
        已选 {{ selected.length }} / {{ tools.length }}
      </span>
    </div>
    <a-table
      :columns="columns"
      :data-source="filtered"
      :locale="{ emptyText }"
      :pagination="false"
      :row-selection="rowSelection"
      :scroll="{ y: height }"
      size="small"
      row-key="id"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'tool'">
          <div class="font-medium">{{ record.label }}</div>
          <div class="text-xs text-muted-foreground">{{ record.server }}</div>
        </template>
        <template v-else-if="column.key === 'status'">
          <StatusDot
            :label="record.disabled ? (record.reason ?? '不可选') : '可选'"
            :tone="record.disabled ? 'off' : 'good'"
          />
        </template>
      </template>
    </a-table>
  </div>
</template>
