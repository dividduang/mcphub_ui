import type { HubKey } from '../api';

import { ref } from 'vue';

import { getKeys } from '../api';

/**
 * 我的 Key 列表——给「选一把接入密钥」的下拉用。
 * 后端一页最多 100 条，取一次就够；Key 列表页自己的分页是另一份数据。
 */
export function useUserKeys() {
  const keys = ref<HubKey[]>([]);
  const loading = ref(false);

  async function load() {
    loading.value = true;
    try {
      const result = await getKeys(1, 100);
      keys.value = result.items;
    } catch {
      // 取不到就当没有 Key：接入配置仍可复制，只是要手填密钥
      keys.value = [];
    } finally {
      loading.value = false;
    }
  }

  return { keys, load, loading };
}
