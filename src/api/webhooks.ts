import type { RepoRef, WebhookUpdate } from '@avalon-initiative/pyn-common-ui'
import type {
  CreatedWebhook,
  WebhookEventType,
  WebhookEventTypeInfo,
  RotatedWebhookSecret,
  Webhook,
  WebhookDelivery,
  WebhookDeliveryPage,
  WebhookDeliveryStatus,
} from '../types/webhook.types'
import { api, call } from './http'

type NewWebhook = { name: string; url: string; event_types?: string[] }

/** The subscriptions of one scope: the server's, an organization's or a repository's. */
export interface WebhooksApi {
  list: () => Promise<Webhook[]>
  get: (id: number) => Promise<Webhook>
  eventTypes: () => Promise<WebhookEventTypeInfo[]>
  create: (body: NewWebhook) => Promise<CreatedWebhook>
  update: (id: number, body: WebhookUpdate) => Promise<Webhook>
  remove: (id: number) => Promise<void>
  rotate: (id: number) => Promise<RotatedWebhookSecret>
  retire: (id: number, secretId: number) => Promise<void>
  deliveries: (
    id: number,
    status: WebhookDeliveryStatus | '',
    before?: number,
  ) => Promise<WebhookDeliveryPage>
  redeliver: (id: number, deliveryId: string) => Promise<WebhookDelivery>
  /** Queues a test delivery; the server scope has no such route. */
  ping?: (id: number) => Promise<WebhookDelivery>
}

const at = (id: number) => ({ params: { path: { id } } })
const secretAt = (id: number, secretId: number) => ({
  params: { path: { id, secret_id: secretId } },
})
const deliveriesAt = (status: WebhookDeliveryStatus | '', before?: number) => ({
  status: status || undefined,
  before,
})

/** The names come from the server's own list, so they are the request's enum values. */
const wireTypes = (names?: string[]) => names as WebhookEventType[] | undefined
const wire = <T extends { event_types?: string[] }>(body: T) => ({
  ...body,
  event_types: wireTypes(body.event_types),
})

export const adminWebhooks: WebhooksApi = {
  list: () => call<Webhook[]>(api.GET('/v1/admin/webhooks')),
  get: (id) => call<Webhook>(api.GET('/v1/admin/webhooks/{id}', at(id))),
  eventTypes: () => call<WebhookEventTypeInfo[]>(api.GET('/v1/admin/webhooks/event-types')),
  create: (body) => call<CreatedWebhook>(api.POST('/v1/admin/webhooks', { body: wire(body) })),
  update: (id, body) =>
    call<Webhook>(api.PATCH('/v1/admin/webhooks/{id}', { ...at(id), body: wire(body) })),
  remove: (id) => call<void>(api.DELETE('/v1/admin/webhooks/{id}', at(id))),
  rotate: (id) => call<RotatedWebhookSecret>(api.POST('/v1/admin/webhooks/{id}/secrets', at(id))),
  retire: (id, secretId) =>
    call<void>(api.DELETE('/v1/admin/webhooks/{id}/secrets/{secret_id}', secretAt(id, secretId))),
  deliveries: (id, status, before) =>
    call<WebhookDeliveryPage>(
      api.GET('/v1/admin/webhooks/{id}/deliveries', {
        params: { path: { id }, query: deliveriesAt(status, before) },
      }),
    ),
  redeliver: (id, deliveryId) =>
    call<WebhookDelivery>(
      api.POST('/v1/admin/webhooks/{id}/deliveries/{delivery_id}/redeliver', {
        params: { path: { id, delivery_id: deliveryId } },
      }),
    ),
}

export const orgWebhooks = (org: string): WebhooksApi => {
  const one = (id: number) => ({ params: { path: { org, id } } })
  return {
    list: () => call<Webhook[]>(api.GET('/v1/orgs/{org}/webhooks', { params: { path: { org } } })),
    get: (id) => call<Webhook>(api.GET('/v1/orgs/{org}/webhooks/{id}', one(id))),
    eventTypes: () =>
      call<WebhookEventTypeInfo[]>(
        api.GET('/v1/orgs/{org}/webhooks/event-types', { params: { path: { org } } }),
      ),
    create: (body) =>
      call<CreatedWebhook>(
        api.POST('/v1/orgs/{org}/webhooks', { params: { path: { org } }, body: wire(body) }),
      ),
    update: (id, body) =>
      call<Webhook>(api.PATCH('/v1/orgs/{org}/webhooks/{id}', { ...one(id), body: wire(body) })),
    remove: (id) => call<void>(api.DELETE('/v1/orgs/{org}/webhooks/{id}', one(id))),
    rotate: (id) =>
      call<RotatedWebhookSecret>(api.POST('/v1/orgs/{org}/webhooks/{id}/secrets', one(id))),
    retire: (id, secretId) =>
      call<void>(
        api.DELETE('/v1/orgs/{org}/webhooks/{id}/secrets/{secret_id}', {
          params: { path: { org, id, secret_id: secretId } },
        }),
      ),
    deliveries: (id, status, before) =>
      call<WebhookDeliveryPage>(
        api.GET('/v1/orgs/{org}/webhooks/{id}/deliveries', {
          params: { path: { org, id }, query: deliveriesAt(status, before) },
        }),
      ),
    redeliver: (id, deliveryId) =>
      call<WebhookDelivery>(
        api.POST('/v1/orgs/{org}/webhooks/{id}/deliveries/{delivery_id}/redeliver', {
          params: { path: { org, id, delivery_id: deliveryId } },
        }),
      ),
    ping: (id) => call<WebhookDelivery>(api.POST('/v1/orgs/{org}/webhooks/{id}/ping', one(id))),
  }
}

export const repoWebhooks = ({ owner, name }: RepoRef): WebhooksApi => {
  const repo = { owner, name }
  const one = (id: number) => ({ params: { path: { ...repo, id } } })
  return {
    list: () =>
      call<Webhook[]>(api.GET('/v1/repos/{owner}/{name}/webhooks', { params: { path: repo } })),
    get: (id) => call<Webhook>(api.GET('/v1/repos/{owner}/{name}/webhooks/{id}', one(id))),
    eventTypes: () =>
      call<WebhookEventTypeInfo[]>(
        api.GET('/v1/repos/{owner}/{name}/webhooks/event-types', { params: { path: repo } }),
      ),
    create: (body) =>
      call<CreatedWebhook>(
        api.POST('/v1/repos/{owner}/{name}/webhooks', {
          params: { path: repo },
          body: wire(body),
        }),
      ),
    update: (id, body) =>
      call<Webhook>(
        api.PATCH('/v1/repos/{owner}/{name}/webhooks/{id}', { ...one(id), body: wire(body) }),
      ),
    remove: (id) => call<void>(api.DELETE('/v1/repos/{owner}/{name}/webhooks/{id}', one(id))),
    rotate: (id) =>
      call<RotatedWebhookSecret>(
        api.POST('/v1/repos/{owner}/{name}/webhooks/{id}/secrets', one(id)),
      ),
    retire: (id, secretId) =>
      call<void>(
        api.DELETE('/v1/repos/{owner}/{name}/webhooks/{id}/secrets/{secret_id}', {
          params: { path: { ...repo, id, secret_id: secretId } },
        }),
      ),
    deliveries: (id, status, before) =>
      call<WebhookDeliveryPage>(
        api.GET('/v1/repos/{owner}/{name}/webhooks/{id}/deliveries', {
          params: { path: { ...repo, id }, query: deliveriesAt(status, before) },
        }),
      ),
    redeliver: (id, deliveryId) =>
      call<WebhookDelivery>(
        api.POST('/v1/repos/{owner}/{name}/webhooks/{id}/deliveries/{delivery_id}/redeliver', {
          params: { path: { ...repo, id, delivery_id: deliveryId } },
        }),
      ),
    ping: (id) =>
      call<WebhookDelivery>(api.POST('/v1/repos/{owner}/{name}/webhooks/{id}/ping', one(id))),
  }
}
