<template>
  <div
    ref="headerRef"
    class="bg-base-100 md:bg-base-100/80 border-base-300/50 overlay-glass sticky z-10 flex min-w-0 items-center gap-1.5 overflow-hidden shadow backdrop-blur-xl transition-all duration-300"
    :class="isStuck ? 'm-0 rounded-none px-4 pt-2 pb-1.5' : 'mx-3 mt-3 rounded-xl p-1'"
    :style="{ top: isMiddleScreen ? '-1px' : `${ctrlsBottom - 1}px` }"
  >
    <button
      class="btn btn-ghost btn-sm shrink-0 gap-1 px-2"
      :title="$t('backToUsers')"
      @click="emit('back')"
    >
      <ArrowLeftIcon class="h-4 w-4" />
      <span class="hidden text-xs font-medium sm:inline">{{ $t('allUsers') }}</span>
    </button>

    <div class="bg-base-300/70 h-4 w-px shrink-0" />

    <div
      ref="pillsRef"
      class="scrollbar-hidden flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pr-2"
    >
      <button
        v-for="bucket in userProxyBuckets"
        :key="bucket.id"
        :data-user-pill="bucket.id"
        class="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm transition-colors"
        :class="
          bucket.id === activeBucket.id
            ? 'bg-primary/15 text-primary font-medium'
            : 'text-base-content/75 hover:bg-base-200 hover:text-base-content'
        "
        @click="emit('switch', bucket.id)"
      >
        <Squares2X2Icon
          v-if="bucket.isShared"
          class="h-3.5 w-3.5 shrink-0"
        />
        <span class="max-w-32 truncate">
          {{ bucket.isShared ? $t('sharedProxyGroups') : bucket.label }}
        </span>
        <StarIconSolid
          v-if="isDefaultProxyUser(bucket.id)"
          class="text-warning h-3 w-3 shrink-0"
        />
        <span
          class="text-xs tabular-nums"
          :class="bucket.id === activeBucket.id ? 'text-primary/80' : 'text-base-content/45'"
        >
          {{ bucket.groups.length }}
        </span>
      </button>
    </div>

    <div class="bg-base-300/70 h-4 w-px shrink-0" />

    <div class="flex shrink-0 items-center gap-0.5">
      <button
        class="btn btn-ghost btn-sm btn-square"
        :class="isCurrentDefault && 'text-warning'"
        @mouseenter="showPinTip"
        @click="handleToggleDefault"
      >
        <StarIconSolid
          v-if="isCurrentDefault"
          class="h-4 w-4"
        />
        <StarIcon
          v-else
          class="h-4 w-4"
        />
      </button>

      <button
        class="btn btn-ghost btn-sm btn-square"
        @mouseenter="showCopyLinkTip"
        @click="handleCopyDirectLink"
      >
        <LinkIcon class="h-4 w-4" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useTooltip } from '@/composables/use-tooltip'
import { showNotification } from '@/helper/notification'
import { ctrlsBottom } from '@/helper/padding-views'
import { isMiddleScreen } from '@/helper/utils'
import {
  isDefaultProxyUser,
  toggleDefaultProxyUser,
  userProxyBuckets,
  type UserProxyBucket,
} from '@/store/proxy-users'
import { ArrowLeftIcon, LinkIcon, Squares2X2Icon, StarIcon } from '@heroicons/vue/24/outline'
import { StarIcon as StarIconSolid } from '@heroicons/vue/24/solid'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  activeBucket: UserProxyBucket
}>()

const emit = defineEmits<{
  back: []
  switch: [userId: string]
}>()

const { t } = useI18n()
const { showTip } = useTooltip()

const headerRef = ref<HTMLElement | null>(null)
const pillsRef = ref<HTMLElement | null>(null)
const isStuck = ref(false)
let observer: IntersectionObserver | null = null

const scrollActivePillIntoView = () => {
  nextTick(() => {
    const container = pillsRef.value
    if (!container) return
    const target = [...container.querySelectorAll<HTMLElement>('[data-user-pill]')].find(
      (el) => el.dataset.userPill === props.activeBucket.id,
    )
    target?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
  })
}

const activeDisplayName = computed(() =>
  props.activeBucket.isShared ? t('sharedProxyGroups') : props.activeBucket.label,
)

const isCurrentDefault = computed(() => isDefaultProxyUser(props.activeBucket.id))

const showPinTip = (e: Event) => {
  showTip(e, t(isCurrentDefault.value ? 'unpinDefaultUser' : 'pinDefaultUser'), {
    delay: [400, 0],
    trigger: 'mouseenter',
  })
}

const showCopyLinkTip = (e: Event) => {
  showTip(e, t('copyUserDirectLink'), {
    delay: [400, 0],
    trigger: 'mouseenter',
  })
}

const handleToggleDefault = () => {
  const pinned = toggleDefaultProxyUser(props.activeBucket.id)
  showNotification({
    content: pinned ? 'defaultUserPinnedNotice' : 'defaultUserUnpinnedNotice',
    params: { name: activeDisplayName.value },
    type: 'alert-success',
    timeout: 2400,
  })
}

const copyText = async (text: string) => {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fallback for non-HTTPS LAN router origins
    }
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  let copied = false
  try {
    copied = document.execCommand('copy')
  } finally {
    document.body.removeChild(textarea)
  }
  return copied
}

const handleCopyDirectLink = async () => {
  const url = `${window.location.origin}${window.location.pathname}${window.location.search}#/proxies?user=${encodeURIComponent(props.activeBucket.id)}`
  const ok = await copyText(url)
  showNotification({
    content: ok ? 'userDirectLinkCopied' : 'userDirectLinkCopyFailed',
    params: { name: activeDisplayName.value },
    type: ok ? 'alert-success' : 'alert-warning',
    timeout: 2400,
  })
}

const createObserver = () => {
  observer?.disconnect()
  if (!headerRef.value) return
  observer = new IntersectionObserver(([entry]) => (isStuck.value = entry.intersectionRatio < 1), {
    threshold: [1],
    rootMargin: `-${Math.max(ctrlsBottom.value, 0)}px 0px 0px 0px`,
  })
  observer.observe(headerRef.value)
}

onMounted(() => {
  createObserver()
  scrollActivePillIntoView()
})
watch(ctrlsBottom, createObserver)
watch(() => props.activeBucket.id, scrollActivePillIntoView)
onBeforeUnmount(() => observer?.disconnect())
</script>
