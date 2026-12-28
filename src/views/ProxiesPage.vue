<template>
  <div
    class="relative flex size-full overflow-hidden"
    :class="[disableProxiesPageTextSelect ? 'select-none' : '']"
  >
    <FolderManagerPanel v-if="foldersUiVisible && folderManagerOpen" />
    <div
      class="max-md:scrollbar-hidden relative h-full min-w-0 flex-1"
      :class="disableProxiesPageScroll ? 'overflow-y-hidden' : 'overflow-y-scroll'"
      :style="padding"
      ref="proxiesRef"
      @scroll.passive="handleScroll"
    >
      <ProxiesCtrl />
      <UserViewHeader
        v-if="isViewingUserDetail && activeUserBucket"
        :active-bucket="activeUserBucket"
        @back="handleBackToUsers"
        @switch="handleSwitchUser"
      />
      <FolderTopBar v-if="foldersUiVisible" />
      <UserOverviewGrid
        v-if="isViewingUserOverview"
        @select="handleSelectUser"
      />
      <div
        v-else-if="isViewingUserDetail && renderPageItems.length === 0 && proxiesFilter"
        class="p-3 md:pr-2"
      >
        <div
          class="base-container text-base-content/55 flex flex-col items-center justify-center gap-2 py-12 text-sm"
        >
          <MagnifyingGlassIcon class="h-7 w-7 opacity-40" />
          <span>{{ $t('noMatchingGroups') }}</span>
          <button
            class="btn btn-ghost btn-sm mt-1"
            @click="proxiesFilter = ''"
          >
            {{ $t('clear') }}
          </button>
        </div>
      </div>
      <div
        v-else
        ref="columnsRef"
        class="flex gap-3 p-3 md:pr-2"
      >
        <VirtualColumn
          v-for="(items, idx) in columns"
          :key="`${cardVariant}-${idx}`"
          ref="columnRefs"
          class="min-w-0 flex-1"
          :data="items"
          :scroll-element="proxiesRef"
          :scroll-margin="scrollMargin"
          :estimate-size="estimatedCardHeight"
          :size-cache-key="cardVariant"
        >
          <template v-slot="{ item }: { item: string }">
            <component
              :is="renderComponent"
              :name="item"
            />
          </template>
        </VirtualColumn>
      </div>
    </div>
    <ProxyGroupChainModal />
  </div>
</template>

<script setup lang="ts">
import { proxiesFilter, proxiesTabShow } from '@/store/proxies'
import { MagnifyingGlassIcon } from '@heroicons/vue/24/outline'
import VirtualColumn from '@/components/common/VirtualColumn.vue'
import ProxiesCtrl from '@/components/controls/ProxiesCtrl'
import FolderManagerPanel from '@/components/proxies/folders/FolderManagerPanel.vue'
import FolderTopBar from '@/components/proxies/folders/FolderTopBar.vue'
import UserOverviewGrid from '@/components/proxies/users/UserOverviewGrid.vue'
import UserViewHeader from '@/components/proxies/users/UserViewHeader.vue'
import ProxyGroup from '@/components/proxies/ProxyGroup.vue'
import ProxyGroupForMobile from '@/components/proxies/ProxyGroupForMobile.vue'
import ProxyProvider from '@/components/proxies/ProxyProvider.vue'
import ProxyGroupChainModal from '@/components/proxies/ProxyGroupChainModal.vue'
import { usePaddingForViews } from '@/composables/use-padding-for-views'
import {
  disableProxiesPageScroll,
  isFoldersVisibleOnProxiesPage,
  renderProxiesPageItems,
} from '@/helper/proxies'
import { proxyGroupChainModalOpen } from '@/helper/proxy-group-chain'
import { PROXY_TAB_TYPE } from '@/constant'
import { isMiddleScreen } from '@/helper/utils'
import { fetchProxies } from '@/assembly/proxies'
import {
  defaultProxyUser,
  disableProxiesPageTextSelect,
  twoColumnProxyGroup,
} from '@/store/settings'
import { folderManagerOpen } from '@/store/proxy-folders'
import {
  activeUserBucket,
  isUserGroupViewActive,
  isViewingUserDetail,
  isViewingUserOverview,
  PROXY_USER_PREFIX_STRIP_KEY,
  selectedProxyUserId,
  shouldClearSearchOnUserSelect,
  userProxyBuckets,
} from '@/store/proxy-users'
import { useResizeObserver, useSessionStorage } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

provide(PROXY_USER_PREFIX_STRIP_KEY, true)

const { padding } = usePaddingForViews({
  offsetTop: 0,
  offsetBottom: 0,
})
const renderPageItems = renderProxiesPageItems
const proxiesRef = ref<HTMLElement | null>(null)

type ScrollAnchor = {
  item: string
  offset: number
  scrollTop: number
}
type SavedScrollPosition = ScrollAnchor | number
type VirtualColumnRef = {
  scrollToItem: (name: string) => boolean
  correctScrollBy: (delta: number) => void
}

const scrollStatus = useSessionStorage<Record<PROXY_TAB_TYPE, SavedScrollPosition>>(
  'cache/proxies-scroll-status',
  {
    [PROXY_TAB_TYPE.PROVIDER]: 0,
    [PROXY_TAB_TYPE.PROXIES]: 0,
  },
)
const columnRefs = ref<VirtualColumnRef[]>([])
let saveFrame = 0

const handleScroll = () => {
  if (!proxiesRef.value) return

  if (!restoringScroll && !saveFrame) {
    const tab = proxiesTabShow.value

    saveFrame = requestAnimationFrame(() => {
      saveFrame = 0
      saveScrollPosition(tab)
    })
  }
  syncScrollMargin()
}

const columnsRef = ref<HTMLElement | null>(null)
const scrollMargin = ref(0)
const syncScrollMargin = () => {
  scrollMargin.value = columnsRef.value?.offsetTop ?? 0
}

const SCROLL_RESTORE_TIMEOUT = 1000
let restoreFrame = 0
let restoreToken = 0
let restoringScroll = false

const findAnchorElement = (item?: string) => {
  const renderedItems = columnsRef.value?.querySelectorAll<HTMLElement>('[data-proxy-page-item]')

  if (!renderedItems) return null

  if (item !== undefined) {
    return [...renderedItems].find((element) => element.dataset.proxyPageItem === item) ?? null
  }

  const viewportTop = proxiesRef.value?.getBoundingClientRect().top ?? 0
  let anchor: HTMLElement | null = null
  let anchorTop = Infinity

  for (const element of renderedItems) {
    const rect = element.getBoundingClientRect()

    if (rect.bottom <= viewportTop || rect.top >= anchorTop) continue

    anchor = element
    anchorTop = rect.top
  }

  return anchor
}

const saveScrollPosition = (tab = proxiesTabShow.value) => {
  if (!proxiesRef.value || restoringScroll) return

  const anchor = findAnchorElement()

  scrollStatus.value[tab] = anchor
    ? {
        item: anchor.dataset.proxyPageItem!,
        offset: anchor.getBoundingClientRect().top - proxiesRef.value.getBoundingClientRect().top,
        scrollTop: proxiesRef.value.scrollTop,
      }
    : proxiesRef.value.scrollTop
}

const cancelScrollRestore = () => {
  restoreToken++
  cancelAnimationFrame(restoreFrame)
  restoreFrame = 0
  restoringScroll = false
}

const restoreScrollPosition = (tab = proxiesTabShow.value) => {
  if (tab === PROXY_TAB_TYPE.PROXIES && isViewingUserOverview.value) {
    cancelScrollRestore()
    const savedOverview = scrollStatus.value[tab]
    if (proxiesRef.value) {
      proxiesRef.value.scrollTop =
        typeof savedOverview === 'number' ? Math.max(0, savedOverview) : 0
    }
    syncScrollMargin()
    return
  }

  const saved = scrollStatus.value[tab]

  if (
    tab === PROXY_TAB_TYPE.PROXIES &&
    isViewingUserDetail.value &&
    typeof saved !== 'number' &&
    saved?.item &&
    !renderPageItems.value.includes(saved.item)
  ) {
    cancelScrollRestore()
    if (proxiesRef.value) {
      proxiesRef.value.scrollTop = 0
    }
    syncScrollMargin()
    return
  }

  const token = ++restoreToken
  const fallbackTop = Math.max(0, Number(typeof saved === 'number' ? saved : saved?.scrollTop) || 0)
  const startTime = performance.now()
  let stableFrames = 0
  let anchorColumn: VirtualColumnRef | undefined

  cancelAnimationFrame(restoreFrame)
  restoringScroll = true

  const restoreWhenReady = () => {
    if (token !== restoreToken) return

    const proxiesEl = proxiesRef.value

    if (!proxiesEl) return

    const isTimedOut = performance.now() - startTime >= SCROLL_RESTORE_TIMEOUT

    if (typeof saved !== 'number' && saved?.item) {
      anchorColumn ??= columnRefs.value.find((column) => column.scrollToItem(saved.item))

      const anchor = findAnchorElement(saved.item)

      if (anchor) {
        const currentOffset =
          anchor.getBoundingClientRect().top - proxiesEl.getBoundingClientRect().top
        const delta = currentOffset - saved.offset

        if (Math.abs(delta) > 1) {
          anchorColumn?.correctScrollBy(delta)
          stableFrames = 0
        } else {
          stableFrames++
        }

        if (stableFrames >= 3 || isTimedOut) {
          finishRestore()

          return
        }
      }

      if (!isTimedOut) {
        restoreFrame = requestAnimationFrame(restoreWhenReady)

        return
      }
    }

    proxiesEl.scrollTop = Math.min(
      fallbackTop,
      Math.max(0, proxiesEl.scrollHeight - proxiesEl.clientHeight),
    )
    finishRestore()
  }

  const finishRestore = () => {
    restoreFrame = 0
    restoringScroll = false
    syncScrollMargin()
  }

  restoreFrame = requestAnimationFrame(restoreWhenReady)
}

watch(proxiesTabShow, (tab, previousTab) => {
  cancelAnimationFrame(saveFrame)
  saveFrame = 0
  saveScrollPosition(previousTab)

  nextTick(() => restoreScrollPosition(tab))
})

const route = useRoute()
const router = useRouter()
let appliedDefaultUserOnce = false

const handleSelectUser = (userId: string) => {
  appliedDefaultUserOnce = true
  if (shouldClearSearchOnUserSelect(userId)) {
    proxiesFilter.value = ''
  }
  selectedProxyUserId.value = userId
  if (route.query.user !== userId) {
    router.push({ query: { ...route.query, user: userId } })
  }
}

const handleSwitchUser = (userId: string) => {
  appliedDefaultUserOnce = true
  selectedProxyUserId.value = userId
  if (route.query.user !== userId) {
    router.replace({ query: { ...route.query, user: userId } })
  }
}

const handleBackToUsers = () => {
  appliedDefaultUserOnce = true
  selectedProxyUserId.value = null
  if (route.query.user !== undefined) {
    const nextQuery = { ...route.query }
    delete nextQuery.user
    router.push({ query: nextQuery })
  }
}

watch(
  [() => route.query.user, userProxyBuckets, isUserGroupViewActive],
  ([rawQueryUser, buckets, active]) => {
    if (!active) return

    const queryUser = typeof rawQueryUser === 'string' ? rawQueryUser : ''

    if (queryUser) {
      appliedDefaultUserOnce = true
      if (buckets.some((bucket) => bucket.id === queryUser)) {
        selectedProxyUserId.value = queryUser
      } else {
        selectedProxyUserId.value = null
        const nextQuery = { ...route.query }
        delete nextQuery.user
        router.replace({ query: nextQuery })
      }
      return
    }

    if (
      !appliedDefaultUserOnce &&
      defaultProxyUser.value &&
      buckets.some((bucket) => bucket.id === defaultProxyUser.value)
    ) {
      appliedDefaultUserOnce = true
      selectedProxyUserId.value = defaultProxyUser.value
      router.replace({ query: { ...route.query, user: defaultProxyUser.value } })
      return
    }

    selectedProxyUserId.value = null
  },
  { immediate: true },
)

const handleKeydown = (e: KeyboardEvent) => {
  if (e.key !== 'Escape') return
  if (!isViewingUserDetail.value || proxyGroupChainModalOpen.value) return
  const target = e.target as HTMLElement | null
  if (
    target &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable)
  ) {
    return
  }
  handleBackToUsers()
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  nextTick(() => {
    syncScrollMargin()
    restoreScrollPosition()
  })
  setTimeout(() => {
    fetchProxies()
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  cancelAnimationFrame(saveFrame)
  saveFrame = 0
  saveScrollPosition()
  cancelScrollRestore()
  selectedProxyUserId.value = null
})

const cardType = computed(() => {
  if (proxiesTabShow.value === PROXY_TAB_TYPE.PROVIDER) {
    return 'provider' as const
  }

  if (isMiddleScreen.value && displayTwoColumns.value) {
    return 'mobile' as const
  }

  return 'group' as const
})

const renderComponent = computed(() => {
  if (cardType.value === 'provider') {
    return ProxyProvider
  }

  if (cardType.value === 'mobile') {
    return ProxyGroupForMobile
  }

  return ProxyGroup
})

const cardVariant = computed(() => `${cardType.value}:${displayTwoColumns.value ? 2 : 1}`)
const estimatedCardHeight = computed(() => (cardType.value === 'mobile' ? 88 : 112))

const foldersUiVisible = isFoldersVisibleOnProxiesPage

const displayTwoColumns = computed(() => {
  if (proxiesTabShow.value === PROXY_TAB_TYPE.PROVIDER && isMiddleScreen.value) {
    return false
  }
  return twoColumnProxyGroup.value && renderPageItems.value.length > 1
})

const filterContent: <T>(all: T[], target: number) => T[] = (all, target) => {
  return all.filter((_, index: number) => index % 2 === target)
}

const columns = computed(() =>
  displayTwoColumns.value
    ? [filterContent(renderPageItems.value, 0), filterContent(renderPageItems.value, 1)]
    : [renderPageItems.value],
)

useResizeObserver(proxiesRef, syncScrollMargin)
watch(
  [foldersUiVisible, isViewingUserDetail, isViewingUserOverview, displayTwoColumns, isMiddleScreen],
  () => nextTick(syncScrollMargin),
)
watch(selectedProxyUserId, () => {
  cancelScrollRestore()
  if (proxiesRef.value) {
    proxiesRef.value.scrollTop = 0
  }
  nextTick(syncScrollMargin)
})
</script>
