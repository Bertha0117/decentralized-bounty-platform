import { createRouter, createWebHistory } from "vue-router";
import { pinia } from "@/stores";
import { useWalletStore } from "@/stores/wallet";

declare module "vue-router" {
  interface RouteMeta {
    requiresAuth?: boolean;
    title?: string;
  }
}

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition;
    if (to.hash) return { el: to.hash, behavior: "smooth" };
    return { top: 0 };
  },
  routes: [
    {
      path: "/",
      name: "home",
      component: () => import("@/views/HomeView.vue"),
      meta: { title: "BountyDAO · 去中心化任务赏金平台" },
    },
    {
      path: "/tasks",
      name: "tasks",
      component: () => import("@/views/TasksView.vue"),
      meta: { title: "任务大厅" },
    },
    {
      path: "/publish",
      name: "publish",
      component: () => import("@/views/PublishTaskView.vue"),
      meta: { title: "发布任务", requiresAuth: true },
    },
    {
      path: "/tasks/:id",
      name: "task-detail",
      component: () => import("@/views/TaskDetailView.vue"),
      meta: { title: "任务详情" },
    },
    {
      path: "/amm",
      name: "amm",
      component: () => import("@/views/AmmView.vue"),
      meta: { title: "AMM 兑换与流动性" },
    },
    {
      path: "/staking",
      name: "staking",
      component: () => import("@/views/StakingView.vue"),
      meta: { title: "BOUNTY 质押" },
    },
    {
      path: "/dao",
      name: "dao",
      component: () => import("@/views/DaoView.vue"),
      meta: { title: "DAO 治理与仲裁" },
    },
    {
      path: "/dao/:id",
      name: "proposal-detail",
      component: () => import("@/views/DaoProposalView.vue"),
      meta: { title: "提案详情" },
    },
    {
      path: "/me",
      name: "profile",
      component: () => import("@/views/ProfileView.vue"),
      meta: { title: "个人中心", requiresAuth: true },
    },
    {
      path: "/chain",
      name: "chain",
      component: () => import("@/views/ChainView.vue"),
      meta: { title: "链上数据" },
    },
    {
      path: "/:pathMatch(.*)*",
      name: "not-found",
      component: () => import("@/views/NotFoundView.vue"),
      meta: { title: "页面不存在" },
    },
  ],
});

router.beforeEach(async (to) => {
  if (to.meta.requiresAuth) {
    const wallet = useWalletStore(pinia);
    if (!wallet.isAuthenticated) {
      const ok = await wallet.requireAuth(to.fullPath);
      if (!ok) return { path: "/" };
    }
  }
  return true;
});

router.afterEach((to) => {
  const base = "BountyDAO";
  if (to.meta.title) {
    document.title = to.meta.title.includes(base) ? to.meta.title : to.meta.title + " · " + base;
  } else {
    document.title = base + " · 去中心化任务赏金平台";
  }
});
