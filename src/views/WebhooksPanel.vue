<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  PynButton,
  PynDrawer,
  PynViewHeader,
  PynViewNotice,
  PynViewStack,
  PynWebhookDetail,
  PynWebhookForm,
  PynWebhooks,
} from '@avalon-initiative/pyn-common-ui'
import { computed, onMounted, ref } from 'vue'
import type { WebhooksApi } from '../api/webhooks'
import { ApiError } from '../api/client'
import { useAction } from '../state/action.state'
import {
  asStatus,
  replaceById,
  replaceDelivery,
  toViewDelivery,
  useEventTypes,
  webhookError,
} from '../state/webhooks.state'
import type { WebhookCreate, WebhookUpdate } from '@avalon-initiative/pyn-common-ui'
import type {
  CreatedWebhook,
  Webhook,
  WebhookDelivery,
  WebhookDeliveryStatus,
} from '../types/webhook.types'

const props = defineProps<{
  api: WebhooksApi
  /** Shown instead of the page when the server lacks the routes. */
  unsupported?: string
}>()

const webhooks = ref<Webhook[]>([])
const missing = ref(false)
const pinged = ref(false)
const selectedId = ref<number | null>(null)
const secret = ref('')
const deliveries = ref<WebhookDelivery[]>([])
const status = ref<WebhookDeliveryStatus | ''>('')
const nextBefore = ref<number | null>(null)
const redelivering = ref('')
const creating = ref(false)
const created = ref('')
const create = useAction(true, webhookError)
const list = useAction()
const detail = useAction(true, webhookError)
const feed = useAction()

const eventTypes = useEventTypes(props.api.eventTypes)

const selected = computed(() => webhooks.value.find((w) => w.id === selectedId.value) ?? null)
const stale = (id: number) => selectedId.value !== id

const loadList = () =>
  list.attempt(async () => {
    try {
      webhooks.value = await props.api.list()
    } catch (e) {
      // An older server has no such route.
      if (!(props.unsupported && e instanceof ApiError && e.code === 'not_found')) throw e
      missing.value = true
    }
  })

const loadDeliveries = (id: number, more = false) =>
  feed.attempt(async () => {
    const page = await props.api.deliveries(
      id,
      status.value,
      more ? (nextBefore.value ?? undefined) : undefined,
    )
    if (stale(id)) return
    deliveries.value = more ? [...deliveries.value, ...page.deliveries] : page.deliveries
    nextBefore.value = page.next_before
  })

const refresh = async (id: number) => {
  const fresh = await props.api.get(id)
  webhooks.value = replaceById(webhooks.value, fresh)
}

const endCreate = () => {
  creating.value = false
  created.value = ''
  create.error.value = ''
}

const select = async (id: number) => {
  endCreate()
  selectedId.value = id
  secret.value = ''
  pinged.value = false
  status.value = ''
  deliveries.value = []
  nextBefore.value = null
  detail.error.value = ''
  await Promise.all([detail.attempt(() => refresh(id)), loadDeliveries(id)])
}

const close = () => {
  endCreate()
  selectedId.value = null
  secret.value = ''
  deliveries.value = []
}

const startCreate = () => {
  close()
  creating.value = true
}

const submit = async (body: WebhookCreate) => {
  let made: CreatedWebhook | undefined
  await create.attempt(async () => {
    made = await props.api.create(body)
  })
  if (!made) return
  const { webhook, secret: once } = made
  webhooks.value = [...webhooks.value, webhook]
  await select(webhook.id)
  creating.value = true
  created.value = once
}

const update = (id: number, body: WebhookUpdate) =>
  detail.attempt(async () => {
    webhooks.value = replaceById(webhooks.value, await props.api.update(id, body))
  })

const remove = (id: number) =>
  detail.attempt(async () => {
    await props.api.remove(id)
    webhooks.value = webhooks.value.filter((w) => w.id !== id)
    close()
  })

const rotate = (id: number) =>
  detail.attempt(async () => {
    const rotated = await props.api.rotate(id)
    await refresh(id)
    if (!stale(id)) secret.value = rotated.secret
  })

const retire = (id: number, secretId: number) =>
  detail.attempt(async () => {
    await props.api.retire(id, secretId)
    await refresh(id)
  })

const filter = (value: string) => {
  status.value = asStatus(value)
  return selectedId.value === null ? undefined : loadDeliveries(selectedId.value)
}

const redeliver = async (id: number, deliveryId: string) => {
  redelivering.value = deliveryId
  await feed.attempt(async () => {
    const next = await props.api.redeliver(id, deliveryId)
    deliveries.value = replaceDelivery(deliveries.value, next)
  })
  redelivering.value = ''
}

const ping = async (id: number) => {
  pinged.value = false
  await detail.attempt(async () => {
    await props.api.ping!(id)
    if (!stale(id)) pinged.value = true
  })
  if (pinged.value) await loadDeliveries(id)
}

onMounted(async () => {
  await loadList()
  if (!missing.value) await eventTypes.load()
})
</script>

<template>
  <PynViewStack>
    <PynViewHeader title="Webhooks" />
    <PynViewNotice v-if="missing" tone="info">{{ unsupported }}</PynViewNotice>
    <PynWebhooks
      v-else
      title=""
      :webhooks="webhooks"
      :selected-id="selectedId ?? undefined"
      :loading="list.busy.value"
      :error="list.error.value"
      @select="select"
      @create="startCreate"
    />
    <PynDrawer
      :open="creating || selected !== null"
      :title="creating ? 'New Webhook' : (selected?.name ?? 'Webhook')"
      @close="close"
    >
      <PynWebhookForm
        v-if="creating"
        :secret="created"
        :event-type-options="eventTypes.options.value"
        :event-types-loading="eventTypes.loading.value"
        :event-types-error="eventTypes.error.value"
        :busy="create.busy.value"
        :error="create.error.value"
        @submit="submit"
        @cancel="close"
        @dismiss="close"
      />
      <PynViewNotice v-if="pinged" tone="success" dismissible persistent @dismiss="pinged = false">
        Test delivery queued. It is listed in the delivery log below.
      </PynViewNotice>
      <PynButton
        v-if="!creating && selected && api.ping"
        label="Send test ping"
        variant="secondary"
        :disabled="detail.busy.value"
        @click="ping(selected.id)"
      />
      <PynWebhookDetail
        v-if="!creating && selected"
        :webhook="selected"
        :secret="secret"
        :event-type-options="eventTypes.options.value"
        :event-types-loading="eventTypes.loading.value"
        :event-types-error="eventTypes.error.value"
        :busy="detail.busy.value"
        :error="detail.error.value"
        :deliveries="deliveries.map(toViewDelivery)"
        :deliveries-status="status"
        :deliveries-has-more="nextBefore !== null"
        :deliveries-loading="feed.busy.value"
        :deliveries-error="feed.error.value"
        can-redeliver
        :redelivering-id="redelivering"
        @dismiss="secret = ''"
        @update="(body) => update(selected!.id, body)"
        @delete="remove"
        @rotate-secret="rotate"
        @retire-secret="(secretId) => retire(selected!.id, secretId)"
        @filter="filter"
        @more="loadDeliveries(selected!.id, true)"
        @redeliver="(deliveryId) => redeliver(selected!.id, deliveryId)"
      />
    </PynDrawer>
  </PynViewStack>
</template>
