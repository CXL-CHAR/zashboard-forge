<template>
  <div class="flex flex-col gap-3 p-3 md:pr-2">
    <div class="flex items-center justify-between gap-2 px-1">
      <div class="text-base-content/50 flex items-center gap-1.5 text-xs tabular-nums">
        <UsersIcon class="h-3.5 w-3.5 shrink-0" />
        <span>
          {{
            $t('userOverviewSummary', {
              users: realUserCount,
              groups: totalGroupCount,
            })
          }}
        </span>
      </div>
      <button
        v-if="showGlobalQuickAccess"
        class="btn btn-ghost btn-xs text-base-content/55 hover:text-base-content gap-1"
        @click="openProxyGroupChain(GLOBAL)"
      >
        <GlobeAltIcon class="h-3.5 w-3.5" />
        <span>{{ GLOBAL }}</span>
      </button>
    </div>

    <div
      v-if="buckets.length > 0"
      class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
    >
      <UserOverviewCard
        v-for="bucket in buckets"
        :key="bucket.id"
        :bucket="bucket"
        @select="emit('select', $event)"
      />
    </div>

    <div
      v-else
      class="base-container text-base-content/55 flex flex-col items-center justify-center gap-2 py-12 text-sm"
    >
      <MagnifyingGlassIcon class="h-7 w-7 opacity-40" />
      <span>{{ $t('noMatchingUsers') }}</span>
      <button
        v-if="proxiesFilter"
        class="btn btn-ghost btn-sm mt-1"
        @click="proxiesFilter = ''"
      >
        {{ $t('clear') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { proxyMap } from '@/assembly/proxies'
import { GLOBAL } from '@/constant'
import { openProxyGroupChain } from '@/helper/proxy-group-chain'
import { proxiesFilter } from '@/store/proxies'
import { filteredUserBuckets, realUserProxyBuckets, userProxyBuckets } from '@/store/proxy-users'
import { displayGlobalByMode } from '@/store/settings'
import { GlobeAltIcon, MagnifyingGlassIcon, UsersIcon } from '@heroicons/vue/24/outline'
import { computed } from 'vue'
import UserOverviewCard from './UserOverviewCard.vue'

const emit = defineEmits<{
  select: [userId: string]
}>()

const buckets = filteredUserBuckets

const realUserCount = computed(() => realUserProxyBuckets.value.length)

const totalGroupCount = computed(() =>
  userProxyBuckets.value.reduce((sum, bucket) => sum + bucket.groups.length, 0),
)

const showGlobalQuickAccess = computed(
  () => !displayGlobalByMode.value && Boolean(proxyMap.value[GLOBAL]),
)
</script>
