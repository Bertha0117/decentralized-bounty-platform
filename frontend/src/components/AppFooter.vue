<script setup lang="ts">
import AppIcon from "@/components/AppIcon.vue";
import { CONTRACTS, ETHERSCAN_BASE } from "@/config/network";
import { useAppStore } from "@/stores/app";
import { useDemoStore } from "@/stores/demo";
import { useToastStore } from "@/stores/toast";
import { shortAddress } from "@/utils/format";

const app = useAppStore();
const demo = useDemoStore();
const toast = useToastStore();

const year = new Date().getFullYear();

function resetDemo() {
  demo.resetDemo();
  toast.success("演示数据已重置", "所有演示状态已恢复初始值");
}

function copyAddress(address: string) {
  navigator.clipboard?.writeText(address).then(
    () => toast.success("合约地址已复制", shortAddress(address, 6, 4)),
    () => toast.info("合约地址", address)
  );
}
</script>

<template>
  <footer class="app-footer">
    <div class="container">
      <div class="footer-top">
        <div class="footer-brand">
          <div class="footer-logo">
            <span class="brand-mark"><span /></span>
            <span class="footer-name">BountyDAO</span>
          </div>
          <p>基于以太坊智能合约的去中心化任务赏金与可信履约平台。赏金托管、成果验收、DAO 仲裁与 AMM 流动性形成完整闭环。</p>
          <div class="footer-chips">
            <span class="chip chip-dark"><span class="footer-dot" :class="{ live: app.mode === 'live' }" />{{ app.modeLabel }}</span>
            <span class="chip chip-dark mono">区块 #{{ app.sync.lastSyncedBlock }}</span>
            <span class="chip chip-dark">{{ app.network.networkName }} · {{ app.network.chainId }}</span>
          </div>
        </div>

        <div class="footer-cols">
          <div class="footer-col">
            <h4>任务</h4>
            <RouterLink to="/tasks">任务大厅</RouterLink>
            <RouterLink to="/publish">发布任务</RouterLink>
            <RouterLink to="/me">我的任务</RouterLink>
            <RouterLink to="/chain">链上数据</RouterLink>
          </div>
          <div class="footer-col">
            <h4>DeFi 与治理</h4>
            <RouterLink to="/amm">AMM 兑换</RouterLink>
            <RouterLink to="/amm?tab=liquidity">提供流动性</RouterLink>
            <RouterLink to="/staking">BOUNTY 质押</RouterLink>
            <RouterLink to="/dao">DAO 治理</RouterLink>
          </div>
          <div class="footer-col">
            <h4>协议</h4>
            <a :href="ETHERSCAN_BASE + '/address/' + CONTRACTS.BountyEscrow" target="_blank" rel="noopener noreferrer">BountyEscrow ↗</a>
            <a :href="ETHERSCAN_BASE + '/address/' + CONTRACTS.AMMRouter" target="_blank" rel="noopener noreferrer">AMMRouter ↗</a>
            <a :href="ETHERSCAN_BASE + '/address/' + CONTRACTS.BountyGovernor" target="_blank" rel="noopener noreferrer">BountyGovernor ↗</a>
            <button type="button" class="footer-link-btn" @click="copyAddress(CONTRACTS.BountyEscrow)">复制托管合约地址</button>
          </div>
        </div>
      </div>

      <div class="footer-bottom">
        <span>© {{ year }} BountyDAO · 大学生课程设计项目，仅用于教学与演示</span>
        <span class="footer-bottom-right">
          <span>非商用 · 测试币无真实价值</span>
          <button type="button" class="footer-link-btn" @click="resetDemo">重置演示数据</button>
        </span>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.app-footer {
  margin-top: 40px;
  padding: 52px 0 24px;
  background: var(--black);
  color: rgba(255, 255, 255, 0.66);
}
.footer-top {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.5fr);
  gap: 48px;
  padding-bottom: 36px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}
.footer-logo {
  display: flex;
  align-items: center;
  gap: 10px;
}
.brand-mark {
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: #232A38;
}
.brand-mark span {
  width: 11px;
  height: 11px;
  background: var(--lime);
  transform: rotate(45deg);
  border-radius: 2px;
}
.footer-name {
  font-size: 19px;
  font-weight: 700;
  color: #fff;
}
.footer-brand p {
  max-width: 440px;
  margin-top: 14px;
  font-size: 13px;
  line-height: 1.7;
}
.footer-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 16px;
}
.footer-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--warning);
}
.footer-dot.live {
  background: var(--lime);
}
.footer-cols {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 24px;
}
.footer-col {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 9px;
  font-size: 13px;
}
.footer-col h4 {
  margin-bottom: 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.4);
}
.footer-col a:hover,
.footer-link-btn:hover {
  color: var(--lime-bright);
}
.footer-link-btn {
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font-size: inherit;
  text-align: left;
}
.footer-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-top: 20px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.42);
  flex-wrap: wrap;
}
.footer-bottom-right {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}
@media (max-width: 900px) {
  .footer-top {
    grid-template-columns: minmax(0, 1fr);
    gap: 32px;
  }
}
@media (max-width: 600px) {
  .app-footer {
    padding-top: 40px;
  }
  .footer-cols {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 26px 16px;
  }
}
</style>
