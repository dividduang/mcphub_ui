<script setup lang="ts">
import { ref, watch } from 'vue';

import { message } from 'antdv-next';

const props = defineProps<{
  keyName: string;
  open: boolean;
  secret: string;
}>();
const emit = defineEmits<{ (e: 'close'): void }>();

const saved = ref(false);
watch(
  () => props.open,
  (open) => {
    if (open) saved.value = false;
  },
);

async function copySecret() {
  try {
    await navigator.clipboard.writeText(props.secret);
    message.success('已复制到剪贴板');
  } catch {
    message.error('剪贴板不可用，请手动复制');
  }
}

function close() {
  if (saved.value) emit('close');
}
</script>

<template>
  <a-modal
    :closable="saved"
    :footer="null"
    :keyboard="false"
    :mask-closable="false"
    :open="open"
    title="密钥已创建"
    @cancel="close"
  >
    <p class="mb-4 text-sm text-muted-foreground">
      这把密钥只显示这一次。关闭后无法再取回，请立即保存到安全位置。
    </p>

    <p class="mb-2 text-sm">
      名称 <span class="font-medium text-foreground">{{ keyName }}</span>
    </p>

    <div class="flex gap-2">
      <a-input :value="secret" readonly />
      <a-button type="primary" @click="copySecret">复制</a-button>
    </div>

    <a-checkbox v-model:checked="saved" class="mt-4">
      我已保存到安全位置
    </a-checkbox>

    <div class="mt-4 flex justify-end">
      <a-button :disabled="!saved" type="primary" @click="close">
        关闭
      </a-button>
    </div>
  </a-modal>
</template>
