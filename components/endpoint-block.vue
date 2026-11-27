<script setup lang="ts">
import type { HubKey } from '../api';

import { computed, ref } from 'vue';

import { useClipboard } from '@vueuse/core';
import { message } from 'antdv-next';

import { keyStatusMeta } from '../api';
import { getKeySecret } from '../composables/key-secrets';

/**
 * 接入信息：端点 + 客户端配置。
 * 端点（贴进客户端的那一半）和密钥（创建时的那一半）必须待在同一个视野里，
 * 所以这个块在「服务目录」和「我的 Keys」两处复用。
 *
 * 密钥来自「我的 Keys」：选中一把本次会话里创建过的 Key，配置里直接填真密钥；
 * 更早创建的 Key 后端只留了哈希，明文取不回来（见 composables/key-secrets.ts），
 * 那时仍用占位符，让人手填。
 */
const props = defineProps<{
  endpoint: string;
  keys?: HubKey[];
  slug: string;
  /**
   * 当前服务的工具行 id。传了（且非空）时，Key 选择器只列「工具范围
   * 覆盖本服务」的 Key——否则为服务 A 建的 Key 也会出现在服务 B 的
   * 接入配置里，选完复制出去一调就 403。外部服务没有工具表时不传，
   * 退化为不过滤（与插件「空范围 Key 可调外部服务」的语义一致）。
   */
  toolIds?: string[];
}>();

const { copy } = useClipboard({ legacy: true });

const selectedKeyId = ref('');

const keyOptions = computed(() =>
  (props.keys ?? [])
    .filter(
      (key) =>
        !props.toolIds ||
        props.toolIds.length === 0 ||
        key.tool_ids.some((id) => props.toolIds?.includes(id)),
    )
    .map((key) => ({
      disabled: key.status !== 'active',
      label:
        key.status === 'active'
          ? key.name
          : `${key.name}（${keyStatusMeta[key.status].label}）`,
      value: key.id,
    })),
);

const selectedSecret = computed(() =>
  selectedKeyId.value ? getKeySecret(selectedKeyId.value) : undefined,
);

/** 客户端配置：选中一把知道明文的 Key 就填真密钥，否则留占位符。 */
const clientConfig = computed(() => {
  const authorization = selectedSecret.value
    ? `Bearer ${selectedSecret.value}`
    : '<MCP_KEY>';
  return JSON.stringify(
    {
      mcpServers: {
        [props.slug]: {
          url: props.endpoint,
          headers: { Authorization: authorization },
        },
      },
    },
    null,
    2,
  );
});

async function copyText(value: string, label: string) {
  try {
    await copy(value);
    message.success(`${label}已复制`);
  } catch {
    message.error('剪贴板不可用，请手动选择并复制');
  }
}
</script>

<template>
  <div class="space-y-3">
    <div>
      <p class="mb-1.5 text-xs text-muted-foreground">服务端点</p>
      <div class="flex items-center gap-2">
        <code
          class="min-w-0 flex-1 truncate rounded-md border border-border bg-accent px-2 py-1.5 font-mono text-xs"
          >{{ endpoint }}</code>
        <a-button size="small" @click="copyText(endpoint, '端点')">复制</a-button>
      </div>
    </div>

    <a-collapse ghost size="small">
      <a-collapse-panel key="client" header="客户端配置">
        <div class="space-y-2">
          <div
            v-if="keyOptions.length > 0"
            class="flex flex-wrap items-center gap-2"
          >
            <span class="text-xs text-muted-foreground">用哪把 Key</span>
            <a-select
              v-model:value="selectedKeyId"
              allow-clear
              class="w-64"
              :options="keyOptions"
              placeholder="选择一把 Key"
              size="small"
            />
          </div>
          <div v-else class="space-y-1">
            <p class="text-xs text-muted-foreground">
              还没有 Key。去「我的 Keys」建一把，回来复制配置就能直接带上密钥。
            </p>
            <router-link
              class="text-xs underline underline-offset-2"
              to="/plugins/mcphub/catalog?tab=keys"
            >
              去建一把 Key
            </router-link>
          </div>
          <p
            v-if="selectedKeyId && !selectedSecret"
            class="text-xs text-muted-foreground"
          >
            这把 Key 的明文只在创建时显示一次，现在取不回来——复制配置后手动把
            <code class="font-mono">&lt;MCP_KEY&gt;</code> 换成它。
          </p>

          <p class="text-xs text-muted-foreground">
            适用于支持 HTTP URL 与自定义 Authorization 头的客户端。选中本次会话里创建的
            Key 会直接填入真密钥，否则用
            <code class="font-mono">&lt;MCP_KEY&gt;</code> 占位。
          </p>
          <pre
            class="overflow-x-auto rounded-md border border-border bg-accent p-3 font-mono text-xs leading-relaxed"
            >{{ clientConfig }}</pre>
          <a-button
            class="mt-2"
            size="small"
            @click="copyText(clientConfig, '配置')"
          >
            复制配置
          </a-button>
        </div>
      </a-collapse-panel>
    </a-collapse>
  </div>
</template>
