<script setup lang="ts">
/**
 * 范围读数：一把 Key 真正能调用的工具数。
 * 有效 = 绑定 ∩ 已授权 ∩ 服务与工具启用；失效的那部分也画出来，让用户看见差距而不是只有一句脚注。
 * 0 / 0 就是「什么都没绑，什么都调不了」——工具级授权下没有「不限范围」这种 Key。
 * unit 给平台 API 的 Key 用（那里数的是端点，不是工具）。
 */
withDefaults(
  defineProps<{
    bound: number;
    unit?: string;
    usable: number;
  }>(),
  { unit: '个工具可调用' },
);

const pct = (value: number, total: number) =>
  total > 0 ? Math.round((value / total) * 100) : 0;
</script>

<template>
  <div class="min-w-0">
    <div class="flex items-baseline gap-2">
      <span class="font-mono text-sm tabular-nums text-foreground">
        {{ usable }} / {{ bound }}
      </span>
      <span class="text-xs text-muted-foreground">{{ unit }}</span>
    </div>
    <div
      class="mt-1.5 flex h-1.5 w-full max-w-56 overflow-hidden rounded-full bg-accent"
      role="presentation"
    >
      <div
        class="h-full bg-primary/70"
        :style="{ width: `${pct(usable, bound)}%` }"
      ></div>
      <div
        v-if="bound > usable"
        class="h-full bg-muted-foreground/25"
        :style="{ width: `${pct(bound - usable, bound)}%` }"
      ></div>
    </div>
  </div>
</template>
