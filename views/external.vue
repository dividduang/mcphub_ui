<script setup lang="ts">
import type { ExternalServer } from '../api';
import type { ExternalSeed } from '../api/external-json';

import { onMounted, ref } from 'vue';

import { confirm, Page, useVbenModal } from '@vben/common-ui';
import { IconifyIcon } from '@vben/icons';

import { message } from 'antdv-next';

import {
  createExternalServer,
  deleteExternalServer,
  getExternalServers,
  getServerTools,
  updateExternalServer,
} from '../api';
import EndpointBlock from '../components/endpoint-block.vue';
import ExternalServerForm from '../components/external-server-form.vue';
import { useUserKeys } from '../composables/use-user-keys';

defineOptions({ name: 'McpHubExternal' });

/**
 * 外部 MCP 服务登记（MCP Hub 子菜单，仅管理）。
 *
 * 这里登记的 MCP 服务器是插件里唯一的服务来源：代码不内置任何服务，
 * 目录里有什么完全由管理员决定。
 * 面向自建部署，上游以内网服务为主，所以 http / https 与私网地址都放行，
 * 唯一硬性要求是主机名能经系统 DNS 解析——见
 * service/external_service.validate_url。
 *
 * 表单本身在 components/external-server-form.vue，表单 ↔ JSON 的规则在
 * api/external-json.ts（纯函数，有单测）。这里只管列表与提交。
 */

const servers = ref<ExternalServer[]>([]);
const editing = ref<ExternalServer | null>(null);
const detail = ref<ExternalServer | null>(null);
// 展开行的工具清单：管理列表接口不带 tools，按需拉一次——接入配置的 Key
// 选择器要按「工具范围覆盖本服务」过滤，没有工具 id 就只能列全量 Key。
const detailTools = ref<string[]>([]);
const busy = ref(false);
const switching = ref<null | string>(null);
const seed = ref<ExternalSeed>(emptySeed());
const formRef = ref<InstanceType<typeof ExternalServerForm>>();

// 接入配置里的 Key 选择器用
const { keys: pickerKeys, load: loadPickerKeys } = useUserKeys();

function emptySeed(): ExternalSeed {
  return {
    description: '',
    headerNames: [],
    name: '',
    transport: 'http',
    url: '',
  };
}

const [Modal, modalApi] = useVbenModal({
  class: 'w-[min(760px,94vw)]',
  title: '增加MCP服务器',
  async onConfirm() {
    const payload = formRef.value?.validate();
    if (!payload) return;
    modalApi.lock();
    busy.value = true;
    try {
      if (editing.value) {
        // 编辑时不改 slug（改了会破坏已分发的 /mcp/ext-<名称> 地址）
        await updateExternalServer(editing.value.id, {
          description: payload.description,
          headers: payload.headers,
          name: payload.name,
          url: payload.url,
        });
        message.success('MCP服务器已保存');
      } else {
        await createExternalServer({
          description: payload.description,
          headers: payload.headers,
          name: payload.name,
          slug: payload.name,
          transport: payload.transport,
          url: payload.url,
        });
        message.success('MCP服务器已增加');
      }
      await modalApi.close();
      await reload();
    } finally {
      busy.value = false;
      modalApi.unlock();
    }
  },
  onOpenChange(open) {
    if (open) return;
    editing.value = null;
  },
});

async function reload() {
  try {
    const result = await getExternalServers();
    servers.value = result.items;
  } catch {
    message.error('MCP服务器列表加载失败，请重试');
  }
}

/** 展开接入信息：顺手拉一次该服务的工具清单，供 Key 选择器按范围过滤。 */
async function expandRow(row: ExternalServer) {
  detail.value = row;
  detailTools.value = [];
  try {
    const result = await getServerTools(row.id);
    detailTools.value = result.items.map((tool) => tool.id);
  } catch {
    // 拉不到就不过滤（退回全量 Key 列表），不阻断接入信息本身
  }
}

function openCreate() {
  editing.value = null;
  seed.value = emptySeed();
  modalApi.setState({ title: '增加MCP服务器' });
  modalApi.open();
}

function openEdit(row: ExternalServer) {
  editing.value = row;
  seed.value = {
    description: row.description,
    headerNames: [...row.header_names],
    name: row.name,
    transport: row.transport,
    url: row.url,
  };
  modalApi.setState({ title: '编辑MCP服务器' });
  modalApi.open();
}

async function toggle(row: ExternalServer, next: boolean) {
  switching.value = row.id;
  try {
    await updateExternalServer(row.id, { enabled: next });
    await reload();
  } catch {
    message.error('状态更新失败，请重试');
  } finally {
    switching.value = null;
  }
}

async function remove(row: ExternalServer) {
  try {
    await confirm({
      content: `删除后 ${row.endpoint} 立即不可用，已发出的上游请求无法撤回。`,
      title: '删除MCP服务器',
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await deleteExternalServer(row.id);
    message.success('MCP服务器已删除');
    await reload();
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  void reload();
  void loadPickerKeys();
});
</script>

<template>
  <Page auto-content-height>
    <div class="flex h-full min-h-0 flex-col gap-4">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-muted-foreground">
          登记自定义 MCP 服务器，挂载为
          <code class="font-mono">/mcp/ext-&lt;标识&gt;</code>。http / https
          与内网地址都可以，唯一要求是主机名能解析。
        </p>
        <a-button type="primary" @click="openCreate">增加MCP服务器</a-button>
      </header>

      <div class="min-h-0 flex-1 overflow-auto">
        <p v-if="servers.length === 0" class="text-sm text-muted-foreground">
          还没有登记 MCP 服务器。
        </p>

        <div v-else class="flex flex-col gap-3">
          <div
            v-for="row in servers"
            :key="row.id"
            class="rounded-lg border border-border bg-card p-4"
          >
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="flex min-w-0 gap-3">
                <span
                  class="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-accent"
                >
                  <IconifyIcon
                    class="size-4 text-muted-foreground"
                    icon="mdi:server-outline"
                  />
                </span>
                <div class="min-w-0">
                  <p class="text-sm font-medium text-foreground">
                    {{ row.name }}
                  </p>
                  <p class="mt-0.5 font-mono text-xs text-muted-foreground">
                    {{ row.slug }} · {{ row.transport }} · {{ row.url }}
                  </p>
                  <p
                    v-if="row.description"
                    class="mt-1 text-xs text-muted-foreground"
                  >
                    {{ row.description }}
                  </p>
                  <p class="mt-1 text-xs text-muted-foreground">
                    请求头 {{ row.header_count }} 个<span v-if="row.header_count">：{{ row.header_names.join('、') }}</span>
                  </p>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <a-switch
                  :checked="row.enabled"
                  checked-children="启用"
                  un-checked-children="停用"
                  :disabled="switching === row.id"
                  :loading="switching === row.id"
                  @change="(checked) => toggle(row, checked as boolean)"
                />
                <a-button size="small" type="link" @click="expandRow(row)">
                  接入信息
                </a-button>
                <a-button size="small" type="link" @click="openEdit(row)">
                  编辑
                </a-button>
                <a-button danger size="small" type="link" @click="remove(row)">
                  删除
                </a-button>
              </div>
            </div>

            <div
              v-if="detail?.id === row.id"
              class="mt-3 border-t border-border pt-3"
            >
              <EndpointBlock
                :endpoint="row.endpoint"
                :keys="pickerKeys"
                :slug="`ext-${row.slug}`"
                :tool-ids="detailTools"
              />
            </div>
          </div>
        </div>
      </div>
    </div>

    <Modal>
      <ExternalServerForm ref="formRef" :editing="!!editing" :seed="seed" />
    </Modal>
  </Page>
</template>
