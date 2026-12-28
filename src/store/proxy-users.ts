import { configs } from '@/assembly/config'
import { activeConnections } from '@/assembly/connections'
import { proxyGroupList, proxyMap } from '@/assembly/proxies'
import { GLOBAL, PROXY_TAB_TYPE, PROXY_TYPE, USER_GROUP_MODE } from '@/constant'
import { getConnectionChains, isHiddenGroup, isProxyGroup } from '@/helper'
import {
  isProxyNodeSearchMode,
  matchProxySearchKeyword,
  proxyGroupContainsMatchingNode,
  proxySearchKeyword,
} from '@/helper/proxy-search'
import { proxiesTabShow } from '@/store/proxies'
import {
  defaultProxyUser,
  manageHiddenGroup,
  proxyUserGroupMode,
  stripUserGroupPrefix,
} from '@/store/settings'
import { computed, ref, watch, type InjectionKey } from 'vue'

export const SHARED_USER_ID = '__shared__'
export const PROXY_USER_PREFIX_STRIP_KEY: InjectionKey<boolean> = Symbol('proxy-user-prefix-strip')

const BRACKET_USER_RE = /^\[([^\]]+)\]\s+(.+)$/
const LEGACY_USER_RE = /^👤\s+(.+?)\s*·\s*(.+)$/
const ENTRY_HINT_RE = /(?:🚀|节点选择|節點選擇|^\s*(?:proxy|select|entry|main)\b)/i

export interface ParsedProxyUser {
  userId: string
  displayName: string
  shortName: string
}

export interface UserProxyBucket {
  id: string
  label: string
  isShared: boolean
  groups: string[]
  entryGroup: string
}

export interface UserTrafficStats {
  downloadSpeed: number
  uploadSpeed: number
  connections: number
}

export interface FilteredUserProxyBucket extends UserProxyBucket {
  matchedGroupCount: number | null
}

export const parseProxyGroupUser = (groupName: string): ParsedProxyUser | null => {
  const bracketMatch = BRACKET_USER_RE.exec(groupName)
  if (bracketMatch) {
    const userId = bracketMatch[1].trim()
    const shortName = bracketMatch[2].trim()
    if (userId && shortName) {
      return { userId, displayName: userId, shortName }
    }
  }

  const legacyMatch = LEGACY_USER_RE.exec(groupName)
  if (legacyMatch) {
    const userId = legacyMatch[1].trim()
    const shortName = legacyMatch[2].trim()
    if (userId && shortName) {
      return { userId, displayName: userId, shortName }
    }
  }

  return null
}

const pickEntryGroup = (groups: string[]): string => {
  if (groups.length <= 1) return groups[0] ?? ''

  const hinted = groups.find((name) => {
    const parsed = parseProxyGroupUser(name)
    return ENTRY_HINT_RE.test(parsed ? parsed.shortName : name)
  })
  if (hinted) return hinted

  const groupSet = new Set(groups)
  const parentSelector = groups.find((name) => {
    const group = proxyMap.value[name]
    if (!group) return false
    const isSelector = group.type.toLowerCase() === PROXY_TYPE.Selector
    return isSelector && (group.all ?? []).some((member) => member !== name && groupSet.has(member))
  })
  if (parentSelector) return parentSelector

  return groups[0]
}

const visibleBaseGroups = computed(() => {
  if (manageHiddenGroup.value) {
    return proxyGroupList.value
  }
  return proxyGroupList.value.filter((name) => !isHiddenGroup(name))
})

const groupedState = computed(() => {
  const userOrder: string[] = []
  const userGroupsMap = new Map<string, string[]>()
  const sharedGroups: string[] = []

  for (const groupName of visibleBaseGroups.value) {
    if (groupName === GLOBAL) continue

    const parsed = parseProxyGroupUser(groupName)
    if (parsed) {
      const existing = userGroupsMap.get(parsed.userId)
      if (existing) {
        existing.push(groupName)
      } else {
        userOrder.push(parsed.userId)
        userGroupsMap.set(parsed.userId, [groupName])
      }
    } else {
      sharedGroups.push(groupName)
    }
  }

  const realBuckets: UserProxyBucket[] = userOrder.map((userId) => {
    const groups = userGroupsMap.get(userId) ?? []
    return {
      id: userId,
      label: userId,
      isShared: false,
      groups,
      entryGroup: pickEntryGroup(groups),
    }
  })

  const buckets: UserProxyBucket[] = [...realBuckets]
  if (sharedGroups.length > 0) {
    buckets.push({
      id: SHARED_USER_ID,
      label: SHARED_USER_ID,
      isShared: true,
      groups: sharedGroups,
      entryGroup: pickEntryGroup(sharedGroups),
    })
  }

  return { realBuckets, buckets }
})

export const realUserProxyBuckets = computed(() => groupedState.value.realBuckets)

export const userProxyBuckets = computed(() => groupedState.value.buckets)

export const hasDetectedProxyUsers = computed(() => realUserProxyBuckets.value.length > 0)

export const isUserGroupViewActive = computed(() => {
  if (proxyUserGroupMode.value === USER_GROUP_MODE.OFF) return false
  if (proxiesTabShow.value !== PROXY_TAB_TYPE.PROXIES) return false
  if (configs.value?.mode?.toUpperCase() === GLOBAL) return false
  return hasDetectedProxyUsers.value
})

export const selectedProxyUserId = ref<string | null>(null)

export const activeUserBucket = computed<UserProxyBucket | null>(() => {
  if (!isUserGroupViewActive.value || !selectedProxyUserId.value) return null
  return userProxyBuckets.value.find((bucket) => bucket.id === selectedProxyUserId.value) ?? null
})

export const isViewingUserOverview = computed(
  () => isUserGroupViewActive.value && !activeUserBucket.value,
)

export const isViewingUserDetail = computed(
  () => isUserGroupViewActive.value && Boolean(activeUserBucket.value),
)

export const activeUserGroupSet = computed<Set<string> | null>(() => {
  if (!activeUserBucket.value) return null
  return new Set(activeUserBucket.value.groups)
})

const groupToUserIdMap = computed(() => {
  const map = new Map<string, string>()
  for (const bucket of userProxyBuckets.value) {
    for (const groupName of bucket.groups) {
      map.set(groupName, bucket.id)
    }
  }
  return map
})

export const userTrafficStatsMap = computed(() => {
  const stats = new Map<string, UserTrafficStats>()
  const lookup = groupToUserIdMap.value
  if (lookup.size === 0) return stats

  for (const connection of activeConnections.value) {
    const chains = getConnectionChains(connection)
    const matchedUsers = new Set<string>()

    for (const chain of chains) {
      const uid = lookup.get(chain)
      if (uid) matchedUsers.add(uid)
    }

    for (const uid of matchedUsers) {
      const prev = stats.get(uid)
      if (prev) {
        prev.downloadSpeed += connection.downloadSpeed || 0
        prev.uploadSpeed += connection.uploadSpeed || 0
        prev.connections += 1
      } else {
        stats.set(uid, {
          downloadSpeed: connection.downloadSpeed || 0,
          uploadSpeed: connection.uploadSpeed || 0,
          connections: 1,
        })
      }
    }
  }

  return stats
})

export const getUserTrafficStats = (userId: string): UserTrafficStats => {
  return (
    userTrafficStatsMap.value.get(userId) ?? {
      downloadSpeed: 0,
      uploadSpeed: 0,
      connections: 0,
    }
  )
}

export const filteredUserBuckets = computed<FilteredUserProxyBucket[]>(() => {
  const keyword = proxySearchKeyword.value
  const buckets = userProxyBuckets.value

  if (!keyword) {
    return buckets.map((bucket) => ({ ...bucket, matchedGroupCount: null }))
  }

  const nodeMode = isProxyNodeSearchMode.value
  const result: FilteredUserProxyBucket[] = []

  for (const bucket of buckets) {
    const userNameMatched = !bucket.isShared && matchProxySearchKeyword(bucket.label, keyword)
    const matchedGroups = bucket.groups.filter((groupName) =>
      nodeMode
        ? proxyGroupContainsMatchingNode(groupName)
        : matchProxySearchKeyword(groupName, keyword),
    )

    if (userNameMatched || matchedGroups.length > 0) {
      result.push({
        ...bucket,
        matchedGroupCount: matchedGroups.length > 0 ? matchedGroups.length : null,
      })
    }
  }

  return result
})

export const stripUserPrefixFromGroupName = (rawName: string, userId?: string): string => {
  if (!rawName || !isProxyGroup(rawName)) return rawName
  const parsed = parseProxyGroupUser(rawName)
  if (!parsed) return rawName
  if (userId && parsed.userId !== userId) return rawName
  return parsed.shortName
}

export const shouldClearSearchOnUserSelect = (userId: string): boolean => {
  const keyword = proxySearchKeyword.value
  if (!keyword) return false

  const bucket = filteredUserBuckets.value.find((item) => item.id === userId)
  if (!bucket) return false

  if (bucket.matchedGroupCount === null) return true

  if (
    !isProxyNodeSearchMode.value &&
    !bucket.isShared &&
    matchProxySearchKeyword(bucket.label, keyword)
  ) {
    const matchedAnyShortGroupName = bucket.groups.some((groupName) =>
      matchProxySearchKeyword(stripUserPrefixFromGroupName(groupName, bucket.id), keyword),
    )
    if (!matchedAnyShortGroupName) return true
  }

  return false
}

export const formatProxyDisplayName = (rawName: string): string => {
  if (!isViewingUserDetail.value || !stripUserGroupPrefix.value) return rawName
  const bucket = activeUserBucket.value
  if (!bucket || bucket.isShared) return rawName
  return stripUserPrefixFromGroupName(rawName, bucket.id)
}

export const isDefaultProxyUser = (userId: string) => defaultProxyUser.value === userId

export const toggleDefaultProxyUser = (userId: string): boolean => {
  if (defaultProxyUser.value === userId) {
    defaultProxyUser.value = ''
    return false
  }
  defaultProxyUser.value = userId
  return true
}

watch(
  userProxyBuckets,
  (buckets) => {
    if (!selectedProxyUserId.value || buckets.length === 0) return
    if (!buckets.some((b) => b.id === selectedProxyUserId.value)) {
      selectedProxyUserId.value = null
    }
  },
  { immediate: true },
)
