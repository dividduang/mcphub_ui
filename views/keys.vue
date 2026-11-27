<script setup lang="ts">
import type { HubKey, HubServer } from '../api';

import { computed, onMounted, ref } from 'vue';

import { confirm, useVbenModal } from '@vben/common-ui';

import { message } from 'antdv-next';

import { useVbenForm } from '#/adapter/form';

import {
  buildToolOptions,
  createKey,
  formatDateTime,
  getCatalog,
  getKeys,
  purgeKey,
  revokeKey,
  scopeSplit,
  toolLabel,
  updateKey,
} from '../api';
import EndpointBlock from '../components/endpoint-block.vue';
import KeyCard from '../components/key-card.vue';
import SecretOnceModal from '../components/secret-once-modal.vue';
import ToolPicker from '../components/tool-picker.vue';
import { forgetKeySecret, rememberKeySecret } from '../composables/key-secrets';

defineOptions({ name: 'McpHubKeys' });

const servers = ref<HubServer[]>([]);
const keys = ref<HubKey[]>([]);
const total = ref(0);
const editing = ref<HubKey | null>(null);
const detail = ref<HubKey | null>(null);
const secret = ref('');
const secretName = ref('');
const showEndpoint = ref(false);
const scope = ref<string[]>([]);

/** 可选范围 = 本人有效授权 ∩ 工具启用 ∩ 服务启用（granted 由后端算好）。 */
const grantedOptions = computed(() =>
  buildToolOptions(
    servers.value,
    (tool, server) => server.enabled && tool.enabled && tool.granted,
  ),
);

const editOptions = computed(() => {
  const key = editing.value;
  return grantedOptions.value.filter(
    (tool) => !key || key.tool_ids.includes(tool.id),
  );
});

/** 编辑时被收掉的范围：原绑定里已不在可选项中的（授权被撤 / 服务停用）。 */
const droppedOnEdit = computed(() => {
  const key = editing.value;
  if (!key) return [];
  const allowed = new Set(editOptions.value.map((tool) => tool.id));
  return key.tool_ids.filter((id) => !allowed.has(id));
});

const detailLost = computed(() => {
  const key = detail.value;
  return key ? scopeSplit(key).lost : [];
});

const [CreateForm, createFormApi] = useVbenForm({
  layout: 'vertical',
  schema: [
    {
      component: 'Input',
      componentProps: {
        maxlength: 64,
        placeholder: '例如 Claude Desktop',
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
  class: 'w-[min(720px,94vw)]',
  title: '创建 Key',
  async onConfirm() {
    const { valid } = await createFormApi.validate();
    if (!valid) return;
    const values = await createFormApi.getValues<{
      expire?: string;
      name: string;
    }>();
    createModalApi.lock();
    try {
      const created = await createKey({
        expire_time: values.expire
          ? new Date(values.expire.replace(' ', 'T')).toISOString()
          : null,
        name: values.name.trim(),
        tool_ids: scope.value,
      });
      await createModalApi.close();
      secret.value = created.secret;
      secretName.value = created.key.name;
      // 明文只在这一刻拿得到：留在内存里，接入配置才能自动填上真密钥
      rememberKeySecret(created.key.id, created.secret);
      await reloadKeys();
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
  class: 'w-[min(720px,94vw)]',
  title: '编辑 Key',
  async onConfirm() {
    if (!editing.value) return;
    const { valid } = await editFormApi.validate();
    if (!valid) return;
    const values = await editFormApi.getValues<{ name: string }>();
    editModalApi.lock();
    try {
      await updateKey(editing.value.id, {
        name: values.name.trim(),
        tool_ids: scope.value,
      });
      message.success('Key 已保存');
      await editModalApi.close();
      editing.value = null;
      await reloadKeys();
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

async function openEdit(row: HubKey) {
  editing.value = row;
  editModalApi.open();
  scope.value = row.tool_ids.filter((id) =>
    grantedOptions.value.some((tool) => tool.id === id),
  );
  await editFormApi.setValues({ name: row.name });
}

async function toggle(row: HubKey) {
  try {
    await confirm({
      content:
        row.status === 'active'
          ? '停用后该 Key 立即无法调用任何工具，可随时重新启用。'
          : '启用后恢复调用能力，范围仍受当前授权限制。',
      title: row.status === 'active' ? '停用 Key' : '启用 Key',
    });
  } catch {
    return;
  }
  await updateKey(row.id, { enabled: row.status !== 'active' });
  message.success('Key 状态已更新');
  await reloadKeys();
}

async function remove(row: HubKey) {
  try {
    await confirm({
      content: '撤销后不可恢复，后续 MCP 请求会被拒绝。',
      title: '永久撤销 Key',
    });
  } catch {
    return;
  }
  await revokeKey(row.id);
  // 撤销后这把 Key 再也调不通：明文必须从内存登记簿里消失，
  // 否则接入配置的 Key 选择器仍能选中它、把明文复制进客户端配置。
  forgetKeySecret(row.id);
  message.success('Key 已永久撤销');
  await reloadKeys();
}

async function purge(row: HubKey) {
  try {
    await confirm({
      content: '删除后记录不可恢复，不影响其他 Key 与授权。',
      title: '删除 Key',
    });
  } catch {
    return;
  }
  await purgeKey(row.id);
  // 与撤销同一套道理：记录都没了，内存里的明文更不能留
  forgetKeySecret(row.id);
  message.success('Key 已删除');
  await reloadKeys();
}

async function reloadKeys() {
  try {
    const result = await getKeys(1, 100);
    keys.value = result.items;
    total.value = result.total;
  } catch {
    message.error('Key 列表加载失败，请重试');
  }
}

async function reload() {
  try {
    // 一次拉全量（个人 Key 量小，后端一页上限 100）：列表和接入配置的
    // Key 选择器共用同一批数据，不再像以前那样各发一次请求。
    // 目录只在挂载时拉：改名 / 停用 / 撤销 / 删除都不改变服务目录，
    // 那些动作走 reloadKeys，不再连带拉全量目录。
    const [catalog, result] = await Promise.all([
      getCatalog(),
      getKeys(1, 100),
    ]);
    servers.value = catalog.servers;
    keys.value = result.items;
    total.value = result.total;
  } catch {
    message.error('Key 列表加载失败，请重试');
  }
}

onMounted(() => {
  void reload();
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-4">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <p class="font-mono text-xs tabular-nums text-muted-foreground">
        共 {{ total }} 把 Key
      </p>
      <div class="flex items-center gap-2">
        <a-button @click="showEndpoint = !showEndpoint">
          {{ showEndpoint ? '收起接入信息' : '展开接入信息' }}
        </a-button>
        <a-button type="primary" @click="openCreate">创建 Key</a-button>
      </div>
    </header>

    <div
      v-if="showEndpoint"
      class="grid gap-6 rounded-lg border border-border bg-card p-4 md:grid-cols-2"
    >
      <div v-for="server in servers" :key="server.id">
        <p class="mb-2 text-sm font-medium text-foreground">
          {{ server.name }}
        </p>
        <EndpointBlock
          :endpoint="server.endpoint"
          :keys="keys"
          :slug="server.slug"
          :tool-ids="server.tools.map((tool) => tool.id)"
        />
      </div>
      <p v-if="servers.length === 0" class="text-sm text-muted-foreground">
        暂无已注册服务。
      </p>
    </div>

    <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-auto">
      <p v-if="keys.length === 0" class="text-sm text-muted-foreground">
        还没有 Key。点右上角「创建 Key」选择可调用的工具，再把端点与配置贴进客户端。
      </p>
      <KeyCard v-for="row in keys" :key="row.id" :item="row">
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
      </KeyCard>
    </div>
  </div>

  <CreateModal>
    <div class="space-y-4">
      <p class="text-sm text-muted-foreground">
        选择这把 Key 可以调用的工具：只有已授权（申请被批准或管理员直授）的工具
        出现在下面。出站时按工具名校验，范围之外的调用会被拒绝。创建后不能再增加
        范围，要扩大就新建一把。
      </p>
      <CreateForm />
      <ToolPicker
        v-model="scope"
        empty-text="当前没有已授权的工具——工具授权来自被批准的申请，批准后这里就会出现可选项"
        :tools="grantedOptions"
      />
    </div>
  </CreateModal>

  <EditModal>
    <div class="space-y-4">
      <EditForm />
      <p v-if="droppedOnEdit.length > 0" class="text-sm text-muted-foreground">
        本次保存会移除 {{ droppedOnEdit.length }}
        个已失效或不可再绑定的工具，无法恢复。
      </p>
      <ToolPicker
        v-model="scope"
        empty-text="该 Key 当前没有可保留的工具"
        :tools="editOptions"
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
    title="Key 范围"
    @cancel="detail = null"
  >
    <div v-if="detail" class="space-y-4">
      <!-- 可调用 = 绑定 ∩ 有效授权 ∩ 启用。三者取交集，空交集就是「什么都调不了」——
           工具级授权下不存在「不限范围」的 Key。 -->
      <div>
        <p class="mb-1.5 text-sm font-medium text-foreground">
          {{
            detail.effective_tool_ids.length > 0
              ? `可调用（${detail.effective_tool_ids.length}）`
              : '调用范围'
          }}
        </p>
        <p
          v-if="detail.effective_tool_ids.length === 0"
          class="text-sm text-muted-foreground"
        >
          {{
            detail.tool_ids.length === 0
              ? '未绑定任何工具：这把 Key 目前不能调用任何工具，编辑它选择工具。'
              : '绑定的工具均已失效（授权被撤销，或服务 / 工具已停用）。'
          }}
        </p>
        <ul v-else class="space-y-1 text-sm">
          <li
            v-for="id in detail.effective_tool_ids"
            :key="id"
            class="text-muted-foreground"
          >
            {{ toolLabel(servers, id) }}
          </li>
        </ul>
      </div>
      <div v-if="detailLost.length > 0">
        <p class="mb-1.5 text-sm font-medium text-foreground">
          已绑定但不可调用（{{ detailLost.length }}）
        </p>
        <ul class="space-y-1 text-sm">
          <li v-for="id in detailLost" :key="id" class="text-muted-foreground">
            {{ toolLabel(servers, id) }}
          </li>
        </ul>
        <p class="mt-2 text-xs text-muted-foreground">
          原因：授权被撤销，或服务 / 工具已停用。保存一次 Key 即可清除这些绑定。
        </p>
      </div>
      <p class="text-xs text-muted-foreground">
        创建于 {{ formatDateTime(detail.created_time) }}
      </p>
    </div>
  </a-modal>
</template>
