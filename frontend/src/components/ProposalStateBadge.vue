<script setup lang="ts">
import { computed } from "vue";
import { PROPOSAL_STATE_META } from "@/utils/task";
import type { ProposalState } from "@/types";

const props = withDefaults(defineProps<{ state: ProposalState; dot?: boolean }>(), { dot: true });
const meta = computed(() => PROPOSAL_STATE_META[props.state] || { label: props.state, tone: "neutral", description: "" });
</script>

<template>
  <span class="badge" :class="['tone-' + meta.tone, { 'badge-dot': dot }]" :title="meta.description">{{ meta.label }}</span>
</template>
