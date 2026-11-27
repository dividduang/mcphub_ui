<script setup lang="ts">
import { computed } from 'vue';

import { useAppConfig } from '@vben/hooks';

/**
 * 平台 API 的接入信息：怎么带 Key 调 FBA 自己的 REST 接口。
 *
 * 只展示调用形状，不替用户拼凭证——API Key 的明文只在创建时显示一次，
 * 这里一律用占位符 <API_KEY>，真实值由用户自己粘进客户端。
 */
const props = defineProps<{
  /** 示例端点：方法 + 路径。 */
  examples?: { method: string; path: string }[];
}>();

const { apiURL } = useAppConfig(import.meta.env, import.meta.env.PROD);

const base = computed(() => (apiURL ?? '').replace(/\/+$/, ''));

const samples = computed(() => {
  const list = props.examples ?? [];
  return list.length > 0
    ? list
    : [{ method: 'GET', path: '/api/v1/sys/users' }];
});
</script>

<template>
  <div class="space-y-3">
    <div>
      <p class="mb-1.5 text-xs text-muted-foreground">调用方式</p>
      <p class="text-xs text-muted-foreground">
        把 API Key 放在 <code class="font-mono">X-Api-Key</code>
        头里调用；Key 的明文只在创建时显示一次。范围外的端点返回
        <span class="font-mono">403</span>，Key 过期或被撤销返回
        <span class="font-mono">401</span>。
      </p>
    </div>

    <div v-for="sample in samples" :key="`${sample.method}-${sample.path}`">
      <pre
        class="overflow-x-auto rounded-md border border-border bg-accent p-3 font-mono text-xs leading-relaxed"
        >curl -X {{ sample.method.toUpperCase() }} \
  -H "X-Api-Key: &lt;API_KEY&gt;" \
  "{{ base }}{{ sample.path }}"</pre>
    </div>

    <p class="text-xs text-muted-foreground">
      密钥请自己保存到安全位置——这里只放占位符，页面不会替你保管凭证。
    </p>
  </div>
</template>
