<template>
  <div class="flex shrink-0 items-center">
    <ProxyIcon
      v-if="icon"
      :icon="icon"
      :margin="iconMargin"
      :size="iconSize"
    />
    <HighlightText
      v-if="filter"
      :text="displayName"
      :filter="filter"
    />
    <template v-else>{{ displayName }}</template>
    <span
      v-if="dialerProxy"
      class="ml-1 inline-flex shrink-0 items-center gap-1 text-[0.85em] opacity-80"
    >
      <span class="italic">via</span>
      <HighlightText
        v-if="filter"
        :text="displayDialerProxy"
        :filter="filter"
      />
      <template v-else>{{ displayDialerProxy }}</template>
    </span>
  </div>
</template>

<script setup lang="ts">
import HighlightText from '@/components/common/HighlightText.vue'
import { proxyMap } from '@/assembly/proxies'
import { formatProxyDisplayName, PROXY_USER_PREFIX_STRIP_KEY } from '@/store/proxy-users'
import { computed, inject } from 'vue'
import ProxyIcon from './ProxyIcon.vue'

const props = withDefaults(
  defineProps<{
    name: string
    iconSize?: number
    iconMargin?: number
    filter?: string
  }>(),
  {
    iconSize: 16,
    iconMargin: 4,
    filter: '',
  },
)

const allowStripPrefix = inject(PROXY_USER_PREFIX_STRIP_KEY, false)
const node = computed(() => proxyMap.value[props.name])
const displayName = computed(() =>
  allowStripPrefix ? formatProxyDisplayName(props.name) : props.name,
)
const icon = computed(() => {
  return node.value?.icon
})
const dialerProxy = computed(() => {
  return node.value?.['dialer-proxy']
})
const displayDialerProxy = computed(() =>
  dialerProxy.value
    ? allowStripPrefix
      ? formatProxyDisplayName(dialerProxy.value)
      : dialerProxy.value
    : '',
)
</script>
