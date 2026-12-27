<template>
  <div
    ref="cardRef"
    role="button"
    tabindex="0"
    :data-proxy-user-card="bucket.id"
    class="base-container group border-base-300/40 hover:border-primary/35 focus-visible:ring-primary flex cursor-pointer flex-col gap-3 border p-4 transition-all duration-200 outline-none hover:shadow-sm focus-visible:ring-2"
    @click="emit('select', bucket.id)"
    @keydown.enter.prevent="emit('select', bucket.id)"
    @keydown.space.prevent="emit('select', bucket.id)"
    @contextmenu.prevent.stop="handleEntryLatencyTest"
  >
    <div class="flex items-center gap-3">
      <div
        class="flex size-9 shrink-0 items-center justify-center rounded-xl text-sm font-semibold select-none"
        :class="bucket.isShared ? 'bg-base-200 text-base-content/70' : 'bg-primary/12 text-primary'"
      >
        <Squares2X2Icon
          v-if="bucket.isShared"
          class="h-4.5 w-4.5"
        />
        <span v-else>{{ avatarInitial }}</span>
      </div>

      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-1.5">
          <span class="text-base-content truncate text-sm font-semibold md:text-base">
            {{ displayTitle }}
          </span>
          <StarIconSolid
            v-if="isDefault"
            class="text-warning h-3.5 w-3.5 shrink-0"
            @mouseenter="showDefaultTip"
          />
          <span
            v-if="bucket.matchedGroupCount !== null"
            class="badge badge-primary badge-soft badge-xs shrink-0 tabular-nums"
          >
            {{ $t('userMatchedGroups', { count: bucket.matchedGroupCount }) }}
          </span>
        </div>
        <div class="text-base-content/45 mt-0.5 flex items-center gap-1.5 text-[11px] tabular-nums">
          <span>{{ $t('userGroupCount', { count: bucket.groups.length }) }}</span>
          <template v-if="trafficStats.connections > 0">
            <span>·</span>
            <span>{{ $t('userActiveConnections', { count: trafficStats.connections }) }}</span>
          </template>
        </div>
      </div>

      <LatencyTag
        v-if="entryProxyGroup"
        :class="twMerge('bg-base-200/50 hover:bg-base-200/80 shrink-0')"
        :loading="isLatencyTesting"
        :name="entryProxyGroup.now"
        :group-name="entryProxyGroup.name"
        @click.stop="handleEntryLatencyTest"
      />
    </div>

    <div
      v-if="entryProxyGroup"
      class="bg-base-200/45 flex min-w-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs"
    >
      <template v-if="entryProxyGroup.now">
        <ArrowRightCircleIcon class="text-base-content/40 h-3.5 w-3.5 shrink-0" />
        <span class="text-base-content/85 truncate font-medium">
          {{ entryNowDisplay }}
        </span>
        <template v-if="finalOutboundDisplay">
          <ChevronRightIcon class="text-base-content/35 h-3 w-3 shrink-0" />
          <span class="text-base-content/60 truncate">
            {{ finalOutboundDisplay }}
          </span>
        </template>
      </template>
      <template v-else-if="entryProxyGroup.type.toLowerCase() === PROXY_TYPE.LoadBalance">
        <CheckCircleIcon class="text-base-content/40 h-3.5 w-3.5 shrink-0" />
        <span class="text-base-content/75 truncate">
          {{ $t('loadBalance') }}
        </span>
      </template>
      <span
        v-else
        class="text-base-content/45 truncate"
      >
        {{ entryGroupDisplayName }}
      </span>
    </div>

    <div class="flex items-center justify-between gap-2 text-xs">
      <div class="text-base-content/45 min-w-0 truncate">
        {{ entryGroupDisplayName }}
      </div>
      <div class="flex shrink-0 items-center gap-1.5">
        <span
          class="tabular-nums transition-colors"
          :class="
            trafficStats.downloadSpeed > 0 ? 'text-primary font-medium' : 'text-base-content/40'
          "
        >
          {{ prettyBytesHelper(trafficStats.downloadSpeed) }}/s
        </span>
        <ChevronRightIcon
          class="text-base-content/30 group-hover:text-base-content/70 h-3.5 w-3.5 transition-all duration-200 group-hover:translate-x-0.5"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { getNowProxyNodeName, proxyGroupLatencyTest, proxyMap } from '@/assembly/proxies'
import { useBounceOnVisible } from '@/composables/use-bounce-on-visible'
import { useTooltip } from '@/composables/use-tooltip'
import { PROXY_TYPE } from '@/constant'
import { prettyBytesHelper } from '@/helper/utils'
import {
  getUserTrafficStats,
  isDefaultProxyUser,
  stripUserPrefixFromGroupName,
  type FilteredUserProxyBucket,
} from '@/store/proxy-users'
import {
  ArrowRightCircleIcon,
  CheckCircleIcon,
  ChevronRightIcon,
  Squares2X2Icon,
} from '@heroicons/vue/24/outline'
import { StarIcon as StarIconSolid } from '@heroicons/vue/24/solid'
import { twMerge } from 'tailwind-merge'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import LatencyTag from '../LatencyTag.vue'

const props = defineProps<{
  bucket: FilteredUserProxyBucket
}>()

const emit = defineEmits<{
  select: [userId: string]
}>()

const { t } = useI18n()
const { showTip } = useTooltip()
const cardRef = ref<HTMLElement>(null!)
const isLatencyTesting = ref(false)

const displayTitle = computed(() =>
  props.bucket.isShared ? t('sharedProxyGroups') : props.bucket.label,
)

const avatarInitial = computed(() => {
  const chars = [...props.bucket.label.trim()]
  return (chars[0] ?? '?').toUpperCase()
})

const isDefault = computed(() => isDefaultProxyUser(props.bucket.id))

const entryProxyGroup = computed(() =>
  props.bucket.entryGroup ? proxyMap.value[props.bucket.entryGroup] : undefined,
)

const entryGroupDisplayName = computed(() => {
  if (!props.bucket.entryGroup) return ''
  if (props.bucket.isShared) return props.bucket.entryGroup
  return stripUserPrefixFromGroupName(props.bucket.entryGroup, props.bucket.id)
})

const entryNowDisplay = computed(() => {
  const now = entryProxyGroup.value?.now
  if (!now) return ''
  if (props.bucket.isShared) return now
  return stripUserPrefixFromGroupName(now, props.bucket.id)
})

const finalOutboundDisplay = computed(() => {
  const now = entryProxyGroup.value?.now
  if (!now) return ''
  const resolved = getNowProxyNodeName(now)
  if (!resolved || resolved === now) return ''
  if (props.bucket.isShared) return resolved
  return stripUserPrefixFromGroupName(resolved, props.bucket.id)
})

const trafficStats = computed(() => getUserTrafficStats(props.bucket.id))

const showDefaultTip = (e: Event) => {
  showTip(e, t('defaultUserPinnedTip'), {
    delay: [300, 0],
    trigger: 'mouseenter',
  })
}

const handleEntryLatencyTest = async () => {
  if (isLatencyTesting.value || !props.bucket.entryGroup) return
  isLatencyTesting.value = true
  try {
    await proxyGroupLatencyTest(props.bucket.entryGroup)
  } finally {
    isLatencyTesting.value = false
  }
}

useBounceOnVisible(cardRef)
</script>
