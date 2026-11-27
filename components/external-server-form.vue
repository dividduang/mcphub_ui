<script setup lang="ts">
import type {
  ExternalFormState,
  ExternalPayload,
  ExternalSeed,
  HeaderRow,
} from '../api/external-json';

import { computed, ref, watch } from 'vue';

import { message } from 'antdv-next';

import {
  HEADER_NAME_RE,
  jsonSyntaxError,
  NAME_MAX_LENGTH,
  NAME_RE,
  parseExternalJson,
  toJson,
} from '../api/external-json';

/**
 * 外部 MCP 服务的登记表单。
 *
 * 组件自己持有表单状态、请求头行和 JSON 文本，父组件只做两件事：
 * 打开时递一个 seed（换对象即重置），确认时调 validate() 拿走结果。
 * 表单 ↔ JSON 的转换规则在 api/external-json.ts 里，纯函数，有单测。
 */
const props = defineProps<{
  /** 编辑既有服务时为 true：URL 与名称登记后不可改。 */
  editing?: boolean;
  seed: ExternalSeed;
}>();

const form = ref<ExternalFormState>({
  description: '',
  name: '',
  transport: 'http',
  url: '',
});
const headerRows = ref<HeaderRow[]>([{ key: '', value: '' }]);
const jsonMode = ref<'form' | 'json'>('form');
const jsonText = ref('');
const nameError = ref('');
/** JSON 模式下的同步失败原因（名称非法、条目为空、语法错都归这里）。 */
const syncError = ref('');

const asJson = computed(() => jsonMode.value === 'json');
const jsonError = computed(() =>
  jsonMode.value === 'json' ? jsonSyntaxError(jsonText.value) : '',
);

function reset() {
  form.value = {
    description: props.seed.description,
    name: props.seed.name,
    transport: props.seed.transport,
    url: props.seed.url,
  };
  // 已登记服务的请求头值不回显（只回名称），所以编辑时留空等用户重填
  headerRows.value = props.seed.headerNames.map((key) => ({ key, value: '' }));
  if (headerRows.value.length === 0) headerRows.value.push({ key: '', value: '' });
  jsonMode.value = 'form';
  jsonText.value = '';
  nameError.value = '';
  syncError.value = '';
}

watch(() => props.seed, reset, { immediate: true });

// JSON 一改动，上一次的同步失败原因就过期了
watch(jsonText, () => {
  syncError.value = '';
});

function addHeaderRow() {
  headerRows.value.push({ key: '', value: '' });
}

function removeHeaderRow(index: number) {
  headerRows.value.splice(index, 1);
}

/** 切到 JSON 时把当前表单灌进文本框；切回表单时不动，由「同步回表单」显式拉回。 */
function onModeChange(mode: 'form' | 'json') {
  if (mode === 'json') {
    jsonText.value = toJson(form.value, headerRows.value);
  }
  syncError.value = '';
  jsonMode.value = mode;
}

/** JSON → 表单。返回 false 表示 JSON 不能用，界面留在 JSON 模式。 */
function syncFromJson(): boolean {
  const result = parseExternalJson(jsonText.value);
  if (!result.ok) {
    // 语法错输入框下方已经实时提示，这里不重复一遍
    if (result.reason !== 'parse') syncError.value = result.message;
    if (result.reason === 'invalid-name') {
      nameError.value = result.message;
    } else if (result.reason === 'empty') {
      message.warning(result.message);
    } else {
      message.error(result.message);
    }
    return false;
  }
  form.value.name = result.name;
  form.value.url = result.url;
  headerRows.value =
    result.headers.length > 0 ? result.headers : [{ key: '', value: '' }];
  nameError.value = '';
  syncError.value = '';
  jsonMode.value = 'form';
  return true;
}

/**
 * 校验并收集表单值。返回 null 表示不合法（提示已经给出）。
 * 在 JSON 模式下先同步回表单：否则用户只填了 JSON，下面的校验会误报「请填写名称」。
 */
function validate(): ExternalPayload | null {
  if (jsonMode.value === 'json' && !syncFromJson()) return null;

  const name = form.value.name.trim();
  if (!name) {
    message.warning('请填写名称');
    return null;
  }
  if (!NAME_RE.test(name)) {
    nameError.value = '标识只能用字母、数字、. _ -，首尾必须是字母或数字（最长 64）';
    return null;
  }
  nameError.value = '';

  if (!form.value.url.trim()) {
    message.warning('请填写上游地址');
    return null;
  }

  const headers: Record<string, string> = {};
  for (const row of headerRows.value) {
    const key = row.key.trim();
    if (!key) continue;
    if (!HEADER_NAME_RE.test(key)) {
      message.warning(`请求头名称不合法：${key}`);
      return null;
    }
    headers[key] = row.value;
  }

  return {
    description: form.value.description,
    headers,
    name,
    transport: form.value.transport,
    url: form.value.url.trim(),
  };
}

defineExpose({ validate });
</script>

<template>
  <div class="space-y-5">
    <div class="flex items-center justify-end gap-2">
      <a-radio-group
        :value="jsonMode"
        size="small"
        @change="onModeChange($event.target.value)"
      >
        <a-radio-button value="form">表单</a-radio-button>
        <a-radio-button value="json">JSON</a-radio-button>
      </a-radio-group>
    </div>

    <template v-if="!asJson">
      <div>
        <label class="mb-1 block text-sm font-medium text-foreground">名称</label>
        <a-input
          v-model:value="form.name"
          allow-clear
          :maxlength="NAME_MAX_LENGTH"
          placeholder="例如 example_mcp"
        />
        <p v-if="nameError" class="mt-1 text-xs text-destructive">
          {{ nameError }}
        </p>
        <p v-else class="mt-1 text-xs text-muted-foreground">
          字母、数字、- 和 _。Agent 用这个名字称呼它，同时决定挂载路径
          <code class="font-mono">/mcp/ext-{{ form.name || '…' }}</code>，登记后不可修改。
        </p>
      </div>

      <div>
        <label class="mb-1 block text-sm font-medium text-foreground">备注</label>
        <a-input
          v-model:value="form.description"
          allow-clear
          :maxlength="2000"
          placeholder="例如：店里的数据库，只读"
        />
        <p class="mt-1 text-xs text-muted-foreground">
          可选：用任何语言写下它的用途、什么时候用。只保存在资源库里，不会交给任何
          Agent。
        </p>
      </div>

      <div>
        <label class="mb-1 block text-sm font-medium text-foreground">运行方式</label>
        <a-radio-group v-model:value="form.transport" disabled>
          <a-radio-button value="http">HTTP</a-radio-button>
        </a-radio-group>
        <p class="mt-1 text-xs text-muted-foreground">
          本插件只代理 Streamable HTTP 上游；SSE 上游暂不支持。
        </p>
      </div>

      <div>
        <label class="mb-1 block text-sm font-medium text-foreground">URL</label>
        <a-input
          v-model:value="form.url"
          allow-clear
          :disabled="editing"
          :maxlength="500"
          placeholder="https://mcp.example.com/svc"
        />
        <p class="mt-1 text-xs text-muted-foreground">
          http / https 均可，内网地址也可以。已登记后不可修改，要换地址请删掉重建。
        </p>
      </div>

      <div>
        <div class="mb-1 flex items-center justify-between">
          <label class="block text-sm font-medium text-foreground">请求头</label>
          <a-button size="small" type="link" @click="addHeaderRow">+ 添加</a-button>
        </div>
        <div class="space-y-2">
          <div
            v-for="(row, index) in headerRows"
            :key="index"
            class="flex items-center gap-2"
          >
            <a-input
              v-model:value="row.key"
              allow-clear
              class="flex-1"
              :maxlength="64"
              placeholder="Authorization"
            />
            <a-input
              v-model:value="row.value"
              allow-clear
              class="flex-1"
              :maxlength="2000"
              placeholder="Bearer sk-…"
            />
            <a-button
              danger
              size="small"
              type="text"
              @click="removeHeaderRow(index)"
            >
              <template #icon>
                <span class="text-base leading-none">×</span>
              </template>
            </a-button>
          </div>
        </div>
        <p class="mt-1 text-xs text-muted-foreground">
          值可以引用环境变量，写作
          <code class="font-mono">${'{'}'NAME'}'}</code>，每个智能体按自己的语法读取它，令牌不会写进它的设置。 请求头值加密保存，
          只在插件向上游发请求时注入，不会显示给终端用户。
        </p>
      </div>
    </template>

    <template v-else>
      <div>
        <p class="mb-2 text-xs text-muted-foreground">
          按 mcpServers 标准形状编辑，保存时同步回表单。
        </p>
        <a-textarea
          v-model:value="jsonText"
          :auto-size="{ minRows: 12, maxRows: 24 }"
          class="font-mono text-xs"
        />
        <p v-if="jsonError" class="mt-1 text-xs text-destructive">
          {{ jsonError }}
        </p>
        <p v-if="syncError" class="mt-1 text-xs text-destructive">
          {{ syncError }}
        </p>
        <a-button class="mt-2" size="small" @click="syncFromJson">
          同步回表单
        </a-button>
      </div>
    </template>

    <p class="text-xs text-muted-foreground">
      这里填的地址就是插件真正会去连的地址；请求头值加密保存，只在出站时注入。
    </p>
  </div>
</template>
