<script setup lang="ts">
import { PynContactForm, PynViewNotice } from '@avalon-initiative/pyn-common-ui'
import type { ContactDetails } from '@avalon-initiative/pyn-common-ui'
import { onMounted, ref } from 'vue'
import { getContact, saveContact } from '../api/directory'
import { useAction } from '../state/action.state'
import { useT } from '../state/i18n.state'

const { t } = useT()
// Saving replaces every field, so the form shows only once the stored details are read.
const contact = ref<ContactDetails | null>(null)
const success = ref('')
const read = useAction()
const save = useAction()

onMounted(() =>
  read.attempt(async () => {
    contact.value = await getContact()
  }),
)

const submit = (next: ContactDetails) =>
  save.attempt(async () => {
    success.value = ''
    contact.value = await saveContact(next)
    success.value = t('directoryViews.contactSaved')
  })
</script>

<template>
  <PynContactForm
    v-if="contact"
    :contact="contact"
    :busy="save.busy.value"
    :error="save.error.value || undefined"
    :success="success || undefined"
    @save="submit"
  />
  <!-- An older server has no contact details: the profile stands without them. -->
  <PynViewNotice v-else-if="read.error.value && !read.missing.value" tone="warning">
    {{ read.error.value }}
  </PynViewNotice>
</template>
