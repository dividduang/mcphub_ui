<script setup lang="ts">
import type { Tone } from '../api/shared';

/**
 * 全局唯一的状态表达：一个 6px 方块 + 等宽文字。
 * 不用彩色 pill —— 一屏出现十几种颜色时，没有一个是重点。
 */
defineProps<{
  label: string;
  tone?: Tone;
}>();

const square: Record<Tone, string> = {
  bad: 'bg-rose-500',
  good: 'bg-emerald-500',
  off: 'bg-zinc-400 dark:bg-zinc-500',
  warn: 'bg-amber-500',
};
</script>

<template>
  <span class="inline-flex items-center gap-2 whitespace-nowrap">
    <span
      class="size-1.5 shrink-0 rounded-[2px]"
      :class="square[tone ?? 'off']"
      aria-hidden="true"
    ></span>
    <span class="font-mono text-xs tabular-nums text-muted-foreground">
      {{ label }}
    </span>
  </span>
</template>
