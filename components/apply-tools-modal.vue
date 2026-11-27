<script setup lang="ts">
import type { HubRequest, HubServer } from '../api';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { message } from 'antdv-next';

import { buildToolOptions, submitRequest } from '../api';
import ToolPicker from './tool-picker.vue';

const props = defineProps<{ servers: HubServer[] }>();
const emit = defineEmits<{ (e: 'submitted'): void }>();

/** 提交结果的文案：approved 是 auto_approve 全命中，partial 是批了一半。 */
function submitResultMessage(status: HubRequest['status']) {
  if (status === 'approved') return '申请已自动授予';
  if (status === 'partial') return '部分工具已授予，其余待管理员处理';
  return '申请已提交，等待管理员处理';
}

const scope = ref<string[]>([]);
const note = ref('');
const options = computed(() =>
  buildToolOptions(
    props.servers,
    (tool, server) => server.enabled && tool.enabled && !tool.granted,
  ),
);

const [Modal, modalApi] = useVbenModal({
  class: 'w-[min(720px,94vw)]',
  title: '申请工具',
  async onConfirm() {
    if (scope.value.length === 0) {
      message.warning('请选择要申请的工具');
      return;
    }
    modalApi.lock();
    try {
      const result = await submitRequest(
        scope.value,
        note.value.trim() || undefined,
      );
      message.success(submitResultMessage(result.status));
      await modalApi.close();
      emit('submitted');
    } finally {
      modalApi.unlock();
    }
  },
  onOpenChange(open) {
    if (!open) {
      scope.value = [];
      note.value = '';
    }
  },
});

function show(preselect: string[] = []) {
  scope.value = preselect;
  note.value = '';
  modalApi.open();
}

defineExpose({ show });
</script>

<template>
  <Modal>
    <div class="space-y-4">
      <p class="text-sm text-muted-foreground">
        标了「自动通过」的工具提交后立即生效，其余保持待处理。提交申请不等于已经获得授权。
      </p>
      <ToolPicker
        v-model="scope"
        empty-text="当前没有可申请的工具（未登记工具行，或都已授权）"
        :tools="options"
      />
      <a-textarea
        v-model:value="note"
        allow-clear
        :maxlength="500"
        placeholder="申请理由（选填）"
        :rows="2"
        show-count
      />
    </div>
  </Modal>
</template>
