import { ref } from 'vue'
import type { PullReviewVerdict } from '@avalon-initiative/pyn-common-ui'

/** Text the pull request page holds before it is sent; kept here so it survives a change of tab. */
export function usePullUnsent() {
  const editingTitle = ref(false)
  const titleDraft = ref('')
  const editingBody = ref(false)
  const bodyDraft = ref('')
  const reviewBody = ref('')
  const reviewVerdict = ref<PullReviewVerdict>('comment')
  const dismissMessage = ref('')
  const replyDraft = ref('')

  function reset() {
    editingTitle.value = false
    titleDraft.value = ''
    editingBody.value = false
    bodyDraft.value = ''
    reviewBody.value = ''
    reviewVerdict.value = 'comment'
    dismissMessage.value = ''
    replyDraft.value = ''
  }

  return {
    editingTitle,
    titleDraft,
    editingBody,
    bodyDraft,
    reviewBody,
    reviewVerdict,
    dismissMessage,
    replyDraft,
    reset,
  }
}
