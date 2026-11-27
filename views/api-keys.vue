<script setup lang="ts">
import type { ApiKeyRow, ApiModule } from '../api';

import { computed, onMounted, ref } from 'vue';

import { confirm, useVbenModal } from '@vben/common-ui';

import { message } from 'antdv-next';

import { useVbenForm } from '#/adapter/form';

import {
  apiScopeSplit,
  createApiKey,
  endpointLabel,
  formatDateTime,
  getApiCatalog,
  getApiKeys,
  purgeApiKey,
  revokeApiKey,
  updateApiKey,
} from '../api';
import ApiEndpointPicker from '../components/api-endpoint-picker.vue';
import ApiKeyCard from '../components/api-key-card.vue';
import ApiUsageBlock from '../components/api-usage-block.vue';
import SecretOnceModal from '../components/secret-once-modal.vue';

defineOptions({ name: 'McpHubApiKeys' });

/**
 * 平台 API 的 Key：申请到端点权限之后，建一把只带这些端点的 API Key（ak_xxx）。
 * 调用时把 Key 放进 X-Api-Key 头——明文只在创建时显示一次。
 */
const keys = ref<ApiKeyRow[]>([]);
const modules = ref<ApiModule[]>([]);
const total = ref(0);
const page = ref(1);
const size = ref(20);
const scope = ref<string[]>([]);
const editing = ref<ApiKeyRow | null>(null);
const detail = ref<ApiKeyRow | null>(null);
const secret = ref('');
const secretName = ref('');
const showUsage = ref(false);

const endpointMap = computed(() => {
  const map = new Map<string, { label: string; tag: string }>();
  for (const module of modules.value) {
    for (const endpoint of module.endpoints) {
      map.set(endpoint.id, {
        label: endpointLabel(endpoint),
        tag: module.tag,
      });
    }
  }
  return map;
});

/** 可绑定的端点 = 已授权 ∩ 启用。 */
const bindable = computed(() =>
  modules.value
    .flatMap((module) => module.endpoints)
    .filter((endpoint) => endpoint.enabled && endpoint.granted),
);

/** 选择器只列可绑定的（按模块分组），其余端点在目录里看得到、这里不占位。 */
const bindModules = computed(() => {
  const ids = new Set(bindable.value.map((endpoint) => endpoint.id));
  return modules.value
    .map((module) => ({
      endpoints: module.endpoints.filter((endpoint) => ids.has(endpoint.id)),
      tag: module.tag,
    }))
    .filter((module) => module.endpoints.length > 0);
});

/** 编辑时只留「仍可绑定」的子集：范围只能收缩，不能靠编辑变大。 */
const editOptions = computed(() => {
  const key = editing.value;
  if (!key) return bindable.value;
  return bindable.value.filter((endpoint) =>
    key.endpoint_ids.includes(endpoint.id),
  );
});

/** 编辑时被收掉的绑定：原绑定里已不可绑定的（授权被撤 / 端点停用）。 */
const droppedOnEdit = computed(() => {
  const key = editing.value;
  if (!key) return [];
  const allowed = new Set(editOptions.value.map((endpoint) => endpoint.id));
  return key.endpoint_ids.filter((id) => !allowed.has(id));
});

/** 编辑时选择器只列「仍可绑定」的那些。 */
const editModules = computed(() => {
  const ids = new Set(editOptions.value.map((endpoint) => endpoint.id));
  return modules.value
    .map((module) => ({
      endpoints: module.endpoints.filter((endpoint) => ids.has(endpoint.id)),
      tag: module.tag,
    }))
    .filter((module) => module.endpoints.length > 0);
});

const detailLost = computed(() => {
  const key = detail.value;
  return key ? apiScopeSplit(key).lost : [];
});

const [CreateForm, createFormApi] = useVbenForm({
  layout: 'vertical',
  schema: [
    {
      component: 'Input',
      componentProps: {
        maxlength: 64,
        placeholder: '例如 数据同步脚本',
      },
      fieldName: 'name',
      label: '名称',
      rules: 'required',
    },
    {
      component: 'DatePicker',
      componentProps: {
        class: 'w-full',
        disabledDate: (current: any) =>
          current && current.valueOf() < Date.now(),
        format: 'YYYY-MM-DD HH:mm:ss',
        placeholder: '留空表示永久有效',
        showTime: true,
        valueFormat: 'YYYY-MM-DD HH:mm:ss',
      },
      fieldName: 'expire',
      label: '有效期',
    },
  ],
  showDefaultActions: false,
});

const [EditForm, editFormApi] = useVbenForm({
  layout: 'vertical',
  schema: [
    {
      component: 'Input',
      componentProps: { maxlength: 64 },
      fieldName: 'name',
      label: '名称',
      rules: 'required',
    },
  ],
  showDefaultActions: false,
});

const [CreateModal, createModalApi] = useVbenModal({
  class: 'w-[min(760px,94vw)]',
  title: '创建 API Key',
  async onConfirm() {
    const { valid } = await createFormApi.validate();
    if (!valid) return;
    const values = await createFormApi.getValues<{
      expire?: string;
      name: string;
    }>();
    createModalApi.lock();
    try {
      const created = await createApiKey({
        endpoint_ids: scope.value,
        expire_time: values.expire
          ? new Date(values.expire.replace(' ', 'T')).toISOString()
          : null,
        name: values.name.trim(),
      });
      await createModalApi.close();
      secret.value = created.secret;
      secretName.value = created.key.name;
      await reloadApiKeys();
    } finally {
      createModalApi.unlock();
    }
  },
  onOpenChange(open) {
    if (!open) return;
    createFormApi.resetForm();
    scope.value = [];
  },
});

const [EditModal, editModalApi] = useVbenModal({
  class: 'w-[min(760px,94vw)]',
  title: '编辑 API Key',
  async onConfirm() {
    if (!editing.value) return;
    const { valid } = await editFormApi.validate();
    if (!valid) return;
    const values = await editFormApi.getValues<{ name: string }>();
    editModalApi.lock();
    try {
      await updateApiKey(editing.value.id, {
        endpoint_ids: scope.value,
        name: values.name.trim(),
      });
      message.success('API Key 已保存');
      await editModalApi.close();
      editing.value = null;
      await reloadApiKeys();
    } finally {
      editModalApi.unlock();
    }
  },
  onOpenChange(open) {
    if (open) return;
    editing.value = null;
  },
});

function openCreate() {
  createModalApi.open();
}

async function openEdit(row: ApiKeyRow) {
  editing.value = row;
  // 只留得下「仍可绑定」的子集：已失效的 id 原样提交只会 403，
  // 界面上也既看不到也勾不掉。清空绑定是合法提交。
  scope.value = row.endpoint_ids.filter((id) =>
    editOptions.value.some((endpoint) => endpoint.id === id),
  );
  editModalApi.open();
  await editFormApi.setValues({ name: row.name });
}

async function toggle(row: ApiKeyRow) {
  try {
    await confirm({
      content:
        row.status === 'active'
          ? '停用后该 Key 立即无法调用任何端点，可随时重新启用。'
          : '启用后恢复调用能力，范围仍受当前授权限制。',
      title: row.status === 'active' ? '停用 API Key' : '启用 API Key',
    });
  } catch {
    return;
  }
  await updateApiKey(row.id, { enabled: row.status !== 'active' });
  message.success('API Key 状态已更新');
  await reloadApiKeys();
}

async function remove(row: ApiKeyRow) {
  try {
    await confirm({
      content: '撤销后不可恢复，后续带 X-Api-Key 的请求会被拒绝。',
      title: '永久撤销 API Key',
    });
  } catch {
    return;
  }
  await revokeApiKey(row.id);
  message.success('API Key 已永久撤销');
  await reloadApiKeys();
}

async function purge(row: ApiKeyRow) {
  try {
    await confirm({
      content: '删除后记录不可恢复，不影响其他 Key 与授权。',
      title: '删除 API Key',
    });
  } catch {
    return;
  }
  await purgeApiKey(row.id);
  message.success('API Key 已删除');
  await reloadApiKeys();
}

async function reloadApiKeys() {
  try {
    const result = await getApiKeys(page.value, size.value);
    keys.value = result.items;
    total.value = result.total;
  } catch {
    message.error('API Key 列表加载失败，请重试');
  }
}

async function reload() {
  try {
    const [catalog, result] = await Promise.all([
      getApiCatalog(),
      getApiKeys(page.value, size.value),
    ]);
    modules.value = catalog.modules;
    keys.value = result.items;
    total.value = result.total;
  } catch {
    message.error('API Key 列表加载失败，请重试');
  }
}

function onPageChange(next: number) {
  page.value = next;
  void reload();
}

onMounted(reload);
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-4">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <p class="font-mono text-xs tabular-nums text-muted-foreground">
        共 {{ total }} 把 API Key
      </p>
      <div class="flex items-center gap-2">
        <a-button @click="showUsage = !showUsage">
          {{ showUsage ? '收起接入信息' : '展开接入信息' }}
        </a-button>
        <a-button type="primary" @click="openCreate">创建 API Key</a-button>
      </div>
    </header>

    <div
      v-if="showUsage"
      class="rounded-lg border border-border bg-card p-4"
    >
      <ApiUsageBlock />
    </div>

    <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-auto">
      <p v-if="keys.length === 0" class="text-sm text-muted-foreground">
        还没有 API Key。先到「服务目录 → 平台 API」申请端点权限，再回来创建。
      </p>
      <ApiKeyCard v-for="row in keys" :key="row.id" :item="row">
        <template #actions>
          <template v-if="row.status !== 'revoked'">
            <a-button size="small" type="link" @click="openEdit(row)">
              编辑
            </a-button>
            <a-button size="small" type="link" @click="toggle(row)">
              {{ row.status === 'active' ? '停用' : '启用' }}
            </a-button>
            <a-button size="small" type="link" @click="detail = row">
              范围
            </a-button>
            <a-button danger size="small" type="link" @click="remove(row)">
              撤销
            </a-button>
          </template>
          <a-button
            v-else
            danger
            size="small"
            type="link"
            @click="purge(row)"
          >
            删除
          </a-button>
        </template>
      </ApiKeyCard>

      <a-pagination
        v-if="total > size"
        v-model:current="page"
        :page-size="size"
        :total="total"
        class="mt-auto pt-2"
        size="small"
        @change="onPageChange"
      />
    </div>
  </div>

  <CreateModal>
    <div class="space-y-4">
      <p class="text-sm text-muted-foreground">
        只能选已授权的端点。范围之外的端点调用时返回 403；创建后不能再扩大范围，要扩大就新建一把。
      </p>
      <CreateForm />
      <ApiEndpointPicker
        v-model="scope"
        empty-text="当前没有可绑定的端点（还没有授权，或端点已停用）"
        mode="bind"
        :modules="bindModules"
      />
    </div>
  </CreateModal>

  <EditModal>
    <div class="space-y-4">
      <EditForm />
      <p v-if="droppedOnEdit.length > 0" class="text-sm text-muted-foreground">
        本次保存会移除 {{ droppedOnEdit.length }}
        个已失效或不可再绑定的端点，无法恢复。
      </p>
      <ApiEndpointPicker
        v-model="scope"
        empty-text="该 Key 当前没有可保留的端点"
        mode="bind"
        :modules="editModules"
      />
    </div>
  </EditModal>

  <SecretOnceModal
    :key-name="secretName"
    :open="!!secret"
    :secret="secret"
    @close="secret = ''"
  />

  <a-modal
    :footer="null"
    :open="!!detail"
    title="API Key 范围"
    @cancel="detail = null"
  >
    <div v-if="detail" class="space-y-4">
      <div>
        <p class="mb-1.5 text-sm font-medium text-foreground">
          可调用（{{ detail.effective_endpoint_ids.length }}）
        </p>
        <p
          v-if="detail.effective_endpoint_ids.length === 0"
          class="text-sm text-muted-foreground"
        >
          没有绑定任何端点，这把 Key 调用不了任何接口。
        </p>
        <ul v-else class="space-y-1 text-sm">
          <li
            v-for="id in detail.effective_endpoint_ids"
            :key="id"
            class="flex items-center justify-between gap-3"
          >
            <span class="min-w-0 truncate font-mono text-xs">
              {{ endpointMap.get(id)?.label ?? id }}
            </span>
            <span class="shrink-0 text-xs text-muted-foreground">
              {{ endpointMap.get(id)?.tag ?? '' }}
            </span>
          </li>
        </ul>
      </div>
      <div v-if="detailLost.length > 0">
        <p class="mb-1.5 text-sm font-medium text-foreground">
          已绑定但不可调用（{{ detailLost.length }}）
        </p>
        <ul class="space-y-1 text-sm">
          <li
            v-for="id in detailLost"
            :key="id"
            class="flex items-center justify-between gap-3"
          >
            <span class="min-w-0 truncate font-mono text-xs">
              {{ endpointMap.get(id)?.label ?? id }}
            </span>
            <span class="shrink-0 text-xs text-muted-foreground">
              {{ endpointMap.get(id)?.tag ?? '' }}
            </span>
          </li>
        </ul>
        <p class="mt-2 text-xs text-muted-foreground">
          原因：授权被撤销，或端点已停用。
        </p>
      </div>
      <p class="text-xs text-muted-foreground">
        创建于 {{ formatDateTime(detail.created_time) }}
      </p>
    </div>
  </a-modal>
</template>
