import type { RouteRecordRaw } from 'vue-router';

/**
 * 四条路由，对应 sys_menu 里 MCP Hub 下的三个子菜单：
 *   /plugins/mcphub/catalog   用户面（服务目录 / 我的申请 / 我的 Keys）
 *   /plugins/mcphub/external  MCP服务器登记（管理）
 *   /plugins/mcphub/admin     管理后台（申请审批 / 用户授权）
 * 本项目的 accessMode 是 backend：路由由 sys_menu 生成，这里保留 routes 文件
 * 只为声明意图（frontend/mixed 模式下才会用到）。
 * /plugins/mcphub 由父级目录自动 redirect 到第一个子菜单。
 * 图标必须落在 @vben-core/base/icons 的离线白名单里（remote iconify 被禁用），
 * 与 menu.sql 保持一致：key-outline / cube-outline / server-outline / cog-outline。
 */
const routes: RouteRecordRaw[] = [
  {
    name: 'PluginMcpHub',
    path: '/plugins/mcphub',
    redirect: '/plugins/mcphub/catalog',
    meta: {
      hideInMenu: true,
      // 必须落在 @vben-core/base/icons 的离线白名单里，否则离线环境不渲染
      icon: 'mdi:key-outline',
      title: 'MCP Hub',
    },
  },
  {
    name: 'PluginMcpHubUser',
    path: '/plugins/mcphub/catalog',
    component: () => import('../views/index.vue'),
    meta: {
      hideInMenu: true,
      icon: 'mdi:cube-outline',
      title: '服务目录',
    },
  },
  {
    name: 'PluginMcpHubExternal',
    path: '/plugins/mcphub/external',
    component: () => import('../views/external.vue'),
    meta: {
      authority: ['sys:mcphub:manage'],
      hideInMenu: true,
      icon: 'mdi:server-outline',
      title: 'MCP服务器',
    },
  },
  {
    name: 'PluginMcpHubAdmin',
    path: '/plugins/mcphub/admin',
    component: () => import('../views/admin/index.vue'),
    meta: {
      authority: ['sys:mcphub:manage'],
      hideInMenu: true,
      icon: 'mdi:cog-outline',
      title: '管理后台',
    },
  },
];

export default routes;
