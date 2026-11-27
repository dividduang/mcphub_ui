<script setup lang="ts">
import type { ApiKeyRow } from '../api';

import { formatExpiry, isExpired, keyStatusMeta } from '../api';
import ScopeReadout from './scope-readout.vue';
import StatusDot from './status-dot.vue';

/**
 * 平台 API 的 Key 行：与工具侧的 Key 行同一副骨架（芯片 + 状态 + 有效期 + 范围读数），
 * 只是范围数的是端点而不是工具。
 */
defineProps<{
  item: ApiKeyRow;
}>();

const masked = (id: string) => `${id.slice(0, 4)}••••${id.slice(-4)}`;
</script>

<template>
  <div
    class="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border border-border bg-card px-4 py-3"
  >
    <span
      class="grid size-9 shrink-0 place-items-center rounded-md border border-border bg-accent"
      aria-hidden="true"
    >
      <span class="flex flex-col gap-[2px]">
        <span class="h-px w-4 bg-muted-foreground/50"></span>
        <span class="h-px w-4 bg-muted-foreground/50"></span>
        <span class="h-px w-2 bg-muted-foreground/50"></span>
      </span>
    </span>

    <div class="min-w-0 flex-1">
      <p class="truncate text-sm font-medium text-foreground">{{ item.name }}</p>
      <p class="mt-0.5 font-mono text-xs tabular-nums text-muted-foreground">
        {{ masked(item.id) }}
      </p>
    </div>

    <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
      <StatusDot
        :label="keyStatusMeta[item.status].label"
        :tone="keyStatusMeta[item.status].tone"
      />
      <StatusDot v-if="isExpired(item.expire_time)" label="已过期" tone="bad" />
      <span class="text-xs text-muted-foreground">
        有效期至
        <span class="font-mono tabular-nums">{{
          formatExpiry(item.expire_time)
        }}</span>
      </span>
    </div>

    <ScopeReadout
      :bound="item.endpoint_ids.length"
      unit="个端点可调用"
      :usable="item.effective_endpoint_ids.length"
    />

    <div class="flex flex-wrap justify-end gap-1">
      <slot name="actions"></slot>
    </div>
  </div>
</template>
