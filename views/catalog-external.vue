<script setup lang="ts">
import type { HubServer, HubTool } from '../api';

import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { computed, onMounted, ref } from 'vue';

import { confirm } from '@vben/common-ui';
import { IconifyIcon } from '@vben/icons';

import { message } from 'antdv-next';

import { useVbenVxeGrid } from '#/adapter/vxe-table';

import {
  enabledMeta,
  flagMeta,
  getCatalog,
  getServerTools,
  updateServer,
  updateTool,
} from '../api';
import ApplyToolsModal from '../components/apply-tools-modal.vue';
import EndpointBlock from '../components/endpoint-block.vue';
import StatusDot from '../components/status-dot.vue';
import { useUserKeys } from '../composables/use-user-keys';

defineOptions({ name: 'McpHubCatalogExternal' });

const props = defineProps<{ canManage?: boolean }>();

const servers = ref<HubServer[]>([]);
const activeSlug = ref('');
const busy = ref(false);
const showEndpoint = ref(false);
// 「刷新工具」的探测态：探测失败时表格照旧显示本地行，只给行内错误
const probing = ref(false);
const probeError = ref('');
// 目录自己的错误态：加载失败和「还没有登记服务」的空列表必须分得开，
// 否则管理员会以为登记没生效而重复登记。失败时左栏直接给重试。
const catalogError = ref('');

const applyModalRef = ref<InstanceType<typeof ApplyToolsModal>>();

// 接入配置里的 Key 选择器用
const { keys: pickerKeys, load: loadPickerKeys } = useUserKeys();

const keyword = ref('');

const activeServer = computed(() =>
  servers.value.find((server) => server.slug === activeSlug.value),
);
// 表格读本地工具行：申请 / 授权 / Key 范围都指向这些行，id 与它们一致。
// 上游清单经「刷新工具」探测后 upsert 落库，所以这里始终是最新的本地视图。
const activeTools = computed(() => activeServer.value?.tools ?? []);
// 没有可申请的工具时（全部已授权，或服务还没探测过、没有工具行），
// 「申请工具」按钮直接禁用，不开空弹窗。
const applyCount = computed(
  () =>
    servers.value
      .filter((server) => server.enabled)
      .flatMap((server) => server.tools)
      .filter((tool) => tool.enabled && !tool.granted).length,
);

function matches(tool: HubTool, text: string) {
  if (!text) return true;
  const needle = text.trim().toLowerCase();
  return `${tool.title} ${tool.name} ${tool.description}`
    .toLowerCase()
    .includes(needle);
}

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: [
      {
        slots: { default: 'tool' },
        title: '工具',
        width: 260,
      },
      { field: 'description', minWidth: 220, showOverflow: 'tooltip', title: '描述' },
      {
        slots: { default: 'state' },
        title: '状态',
        width: 96,
      },
      {
        slots: { default: 'granted' },
        title: '我的授权',
        width: 104,
      },
      ...(props.canManage
        ? [
            {
              slots: { default: 'auto' },
              title: '审批',
              width: 104,
            },
          ]
        : []),
      {
        fixed: 'right',
        slots: { default: 'actions' },
        title: '操作',
        width: props.canManage ? 200 : 96,
      },
    ],
    height: 'auto',
    proxyConfig: {
      ajax: {
        query: async ({ page }, values) => {
          const rows = activeTools.value.filter((tool) =>
            matches(tool, values?.keyword ?? ''),
          );
          const start = (page.currentPage - 1) * page.pageSize;
          return {
            items: rows.slice(start, start + page.pageSize),
            total: rows.length,
          };
        },
      },
    },
    // 行键用本地工具行的 id：申请 / 授权都指向它
    rowConfig: { isHover: true, keyField: 'id' },
    toolbarConfig: { custom: true, refresh: true, zoom: true },
  } as VxeTableGridOptions<HubTool>,
});

function applyFilters() {
  void gridApi.query({ keyword: keyword.value });
}

async function reload() {
  try {
    const catalog = await getCatalog();
    catalogError.value = '';
    servers.value = catalog.servers;
    if (!servers.value.some((server) => server.slug === activeSlug.value)) {
      activeSlug.value = servers.value[0]?.slug ?? '';
    }
    applyFilters();
  } catch {
    catalogError.value = '服务目录加载失败，请重试';
  }
}

function selectServer(slug: string) {
  activeSlug.value = slug;
  applyFilters();
}

function openApply(tool?: HubTool) {
  applyModalRef.value?.show(tool ? [tool.id] : []);
}

/**
 * 向上游探测工具清单（落库）后重拉目录。
 * 探测失败不影响表格——本地行是上一次探测的结果，照常展示，只提示错误。
 */
async function probeTools() {
  const server = activeServer.value;
  if (!server) return;
  probing.value = true;
  probeError.value = '';
  try {
    const result = await getServerTools(server.id, true);
    probeError.value = result.error ?? '';
    await reload();
  } catch {
    probeError.value = '工具清单刷新失败，请重试';
  } finally {
    probing.value = false;
  }
}

async function toggleServer(server: HubServer) {
  try {
    await confirm({
      content: server.enabled
        ? '停用后该服务的全部 MCP 调用都会被拒绝，不会撤回已发出的上游请求。'
        : '启用后只恢复服务可用性，不会给任何用户新增授权。',
      title: server.enabled ? '停用服务' : '启用服务',
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await updateServer(server.id, !server.enabled);
    message.success('服务状态已更新');
    await reload();
  } finally {
    busy.value = false;
  }
}

async function toggleTool(tool: HubTool, field: 'auto_approve' | 'enabled') {
  const turningOn = !tool[field];
  const messages =
    field === 'enabled'
      ? {
          off: '停用后所有 Key 都无法调用该工具，不会撤回已发出的上游请求。',
          on: '启用后已授权用户可以调用该工具。',
        }
      : {
          off: '关闭后新申请需要逐个批准。',
          on: '自动通过意味着用户提交申请即获得该工具，不追溯改变旧授权。',
        };
  try {
    await confirm({
      content: turningOn ? messages.on : messages.off,
      title: '变更工具配置',
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await updateTool(tool.id, { [field]: turningOn });
    message.success('工具配置已保存');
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
  <div class="flex h-full min-h-0 gap-4">
    <aside class="flex w-52 shrink-0 flex-col gap-2 overflow-auto">
      <p class="text-xs text-muted-foreground">已登记的服务</p>
      <p v-if="catalogError" class="text-sm text-destructive">
        {{ catalogError }}
        <a-button size="small" type="link" @click="reload()">
          重试
        </a-button>
      </p>
      <p v-else-if="servers.length === 0" class="text-sm text-muted-foreground">
        还没有登记服务，请到「MCP服务器」页添加。
      </p>
      <nav v-else class="flex flex-col gap-1">
        <button
          v-for="server in servers"
          :key="server.slug"
          class="flex h-8 items-center gap-2 rounded-md px-2 text-left transition-colors"
          :class="
            server.slug === activeSlug
              ? 'bg-accent text-foreground'
              : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
          "
          type="button"
          @click="selectServer(server.slug)"
        >
          <IconifyIcon class="size-4 shrink-0" icon="mdi:server-outline" />
          <span class="min-w-0 flex-1 truncate text-sm">{{ server.name }}</span>
          <StatusDot
            :label="enabledMeta(server.enabled).label"
            :tone="enabledMeta(server.enabled).tone"
          />
        </button>
      </nav>
    </aside>

    <section class="flex min-h-0 flex-1 flex-col gap-3">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <span class="font-mono text-xs tabular-nums text-muted-foreground">
          {{ activeTools.length }} 个工具
        </span>
        <div class="flex flex-wrap items-center gap-2">
          <a-button
            v-if="props.canManage && activeServer"
            :disabled="busy"
            @click="toggleServer(activeServer)"
          >
            {{ activeServer.enabled ? '停用服务' : '启用服务' }}
          </a-button>
          <a-button
            type="primary"
            :disabled="applyCount === 0 || busy"
            @click="openApply()"
          >
            申请工具
          </a-button>
          <a-button :loading="probing" :disabled="!activeServer" @click="probeTools()">
            刷新工具
          </a-button>
          <a-button @click="showEndpoint = !showEndpoint">
            {{ showEndpoint ? '收起接入信息' : '展开接入信息' }}
          </a-button>
        </div>
      </header>

      <div
        v-if="showEndpoint && activeServer"
        class="rounded-lg border border-border bg-card p-4"
      >
        <EndpointBlock
          :endpoint="activeServer.endpoint"
          :keys="pickerKeys"
          :slug="activeServer.slug"
          :tool-ids="activeTools.map((tool) => tool.id)"
        />
      </div>

      <!-- 紧凑筛选行：一行放完，不占表格高度 -->
      <div class="flex flex-wrap items-center gap-2">
        <a-input
          v-model:value="keyword"
          allow-clear
          class="w-56"
          placeholder="工具名称或描述"
          @press-enter="applyFilters"
        />
        <a-button @click="applyFilters">搜索</a-button>
        <a-button @click="keyword = ''; applyFilters()">重置</a-button>
        <span class="text-xs text-muted-foreground">
          工具清单来自上游，探测成功后落在本地；调用按 Key 的工具范围放行。
        </span>
      </div>

      <p v-if="probeError" class="text-sm text-destructive">
        {{ probeError }}
        <a-button size="small" type="link" @click="probeTools()">
          重试
        </a-button>
      </p>
      <p v-else-if="!activeServer" class="text-sm text-muted-foreground">
        选择左侧的服务查看它的工具。
      </p>
      <p
        v-else-if="activeTools.length === 0"
        class="text-sm text-muted-foreground"
      >
        还没有这个服务的工具清单，点「刷新工具」从上游拉取。
      </p>

      <div v-if="activeServer && activeTools.length > 0" class="min-h-0 flex-1">
        <Grid>
          <template #tool="{ row }">
            <div class="font-medium">{{ row.title }}</div>
            <div class="font-mono text-xs text-muted-foreground">
              {{ row.name }}
            </div>
          </template>
          <template #state="{ row }">
            <StatusDot
              :label="enabledMeta(row.enabled).label"
              :tone="enabledMeta(row.enabled).tone"
            />
          </template>
          <template #granted="{ row }">
            <StatusDot
              :label="flagMeta(row.granted, '已授权', '未授权').label"
              :tone="flagMeta(row.granted, '已授权', '未授权').tone"
            />
          </template>
          <template #auto="{ row }">
            <StatusDot
              :label="flagMeta(row.auto_approve, '自动通过', '需审批').label"
              :tone="flagMeta(row.auto_approve, '自动通过', '需审批').tone"
            />
          </template>
          <template #actions="{ row }">
            <div class="flex flex-wrap justify-end gap-1">
              <a-button
                v-if="!row.granted && row.enabled && activeServer?.enabled"
                size="small"
                type="link"
                :disabled="busy"
                @click="openApply(row)"
              >
                申请
              </a-button>
              <template v-if="props.canManage">
                <a-button
                  size="small"
                  type="link"
                  :disabled="busy"
                  @click="toggleTool(row, 'enabled')"
                >
                  {{ row.enabled ? '停用' : '启用' }}
                </a-button>
                <a-button
                  size="small"
                  type="link"
                  :disabled="busy"
                  @click="toggleTool(row, 'auto_approve')"
                >
                  {{ row.auto_approve ? '改需审批' : '改自动通过' }}
                </a-button>
              </template>
            </div>
          </template>
        </Grid>
      </div>
    </section>
  </div>

  <ApplyToolsModal ref="applyModalRef" :servers="servers" @submitted="reload" />
</template>
