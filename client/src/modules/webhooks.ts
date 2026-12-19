import { tanakaRequest } from '@/modules/tanakaApi'
import type { SearchRating } from '@/modules/searchQuery'

export const webhooksApi = '/tanaka-api/webhooks'

export type WebhookFormat = 'discord' | 'json'
export type WebhookPreviewMode = 'off' | 'general' | 'all'
export type WebhookOrigin = 'user' | 'sync'

export type WebhookEvent =
  | 'favorite.added'
  | 'favorite.removed'
  | 'album.item_added'
  | 'album.item_removed'
  | 'album.created'
  | 'album.member_joined'

export interface WebhookContentConfig {
  boardLink: boolean
  tanakaLink: boolean
  tags: boolean
  albumName: boolean
  note: boolean
}

export interface WebhookConfig {
  version: number
  events: WebhookEvent[]
  scopeBoard?: string
  scopeAlbumId?: number | null
  delaySeconds: number
  ratings: SearchRating[]
  previewMode: WebhookPreviewMode
  content: WebhookContentConfig
  origins: WebhookOrigin[]
}

export interface WebhookItem {
  id: number
  albumId?: number
  albumTitle?: string
  name: string
  urlHint: string
  format: WebhookFormat
  hasSecret: boolean
  secret?: string
  enabled: boolean
  failureCount: number
  disabledReason?: string
  config: WebhookConfig
  createdAt: string
  updatedAt: string
}

export interface WebhookDelivery {
  id: number
  event: string
  origin: string
  actorName?: string
  board?: string
  postId?: number
  status: 'pending' | 'sent' | 'failed' | 'dropped'
  deliverAfter: string
  attempts: number
  lastStatusCode?: number
  lastError?: string
  sentAt?: string
  createdAt: string
}

export interface WebhookTestOutcome {
  ok: boolean
  statusCode?: number
  error?: string
}

export interface WebhookWritePayload {
  albumId?: number
  name?: string
  url?: string
  format?: WebhookFormat
  enabled?: boolean
  rotateSecret?: boolean
  config?: WebhookConfig
}

export function defaultWebhookConfig(isAlbumHook: boolean): WebhookConfig {
  return {
    version: 1,
    events: isAlbumHook ? ['album.item_added'] : ['favorite.added'],
    scopeBoard: '',
    scopeAlbumId: null,
    delaySeconds: 10,
    ratings: ['safe', 'sensitive', 'questionable', 'explicit'],
    previewMode: 'general',
    content: {
      boardLink: true,
      tanakaLink: true,
      tags: false,
      albumName: true,
      note: true
    },
    origins: ['user']
  }
}

export function isDiscordWebhookUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim())
    const host = parsed.hostname.toLowerCase()
    return (host === 'discord.com' || host.endsWith('.discord.com') || host === 'discordapp.com' || host.endsWith('.discordapp.com')) &&
      parsed.pathname.startsWith('/api/webhooks/')
  } catch {
    return false
  }
}

export function delayLabel(seconds: number): string {
  if (seconds <= 0) return 'Instant'
  if (seconds < 60) return `${seconds}s delay`
  if (seconds % 60 === 0) return `${seconds / 60}m delay`
  return `${seconds}s delay`
}

export function eventLabel(event: string): string {
  switch (event) {
    case 'favorite.added': return 'Favorite added'
    case 'favorite.removed': return 'Favorite removed'
    case 'album.item_added': return 'Item added'
    case 'album.item_removed': return 'Item removed'
    case 'album.created': return 'Album created'
    case 'album.member_joined': return 'Member joined'
    case 'webhook.test': return 'Test'
    default: return event
  }
}

export function webhookSummary(hook: WebhookItem): string {
  const parts: string[] = [
    hook.format === 'discord' ? 'Discord' : 'JSON'
  ]
  if (hook.albumTitle) {
    parts.push(`Album: ${hook.albumTitle}`)
  }
  const eventCount = hook.config.events.length
  if (eventCount === 1) {
    parts.push(eventLabel(hook.config.events[0]))
  } else if (eventCount > 1) {
    parts.push(`${eventCount} events`)
  }
  parts.push(delayLabel(hook.config.delaySeconds))
  return parts.join(' · ')
}

export function listWebhooks(albumId?: number): Promise<WebhookItem[]> {
  const query = albumId ? `?albumId=${encodeURIComponent(String(albumId))}` : ''
  return tanakaRequest<WebhookItem[]>(`${webhooksApi}${query}`)
}

export function createWebhook(payload: WebhookWritePayload, csrfToken: string): Promise<WebhookItem> {
  return tanakaRequest<WebhookItem>(webhooksApi, 'POST', payload, csrfToken)
}

export function updateWebhook(id: number, payload: WebhookWritePayload, csrfToken: string): Promise<WebhookItem> {
  return tanakaRequest<WebhookItem>(`${webhooksApi}/${encodeURIComponent(String(id))}`, 'PATCH', payload, csrfToken)
}

export function deleteWebhook(id: number, csrfToken: string): Promise<{ deleted: boolean }> {
  return tanakaRequest<{ deleted: boolean }>(`${webhooksApi}/${encodeURIComponent(String(id))}`, 'DELETE', undefined, csrfToken)
}

export function testWebhook(id: number, csrfToken: string): Promise<WebhookTestOutcome> {
  return tanakaRequest<WebhookTestOutcome>(`${webhooksApi}/${encodeURIComponent(String(id))}/test`, 'POST', {}, csrfToken)
}

export function listWebhookDeliveries(id: number): Promise<WebhookDelivery[]> {
  return tanakaRequest<WebhookDelivery[]>(`${webhooksApi}/${encodeURIComponent(String(id))}/deliveries`)
}
