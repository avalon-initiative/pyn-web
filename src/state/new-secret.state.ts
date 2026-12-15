import { ref } from 'vue'
import type { AgentCreated } from '@avalon-initiative/pyn-common-ui'

/** What a creating page hands to the list it returns to; the secret is shown once and never kept past that. */
export const newTokenSecret = ref('')
export const newAgent = ref<AgentCreated>()
