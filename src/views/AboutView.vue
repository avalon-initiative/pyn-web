<script setup lang="ts">
import {
  PynButton,
  PynCallToAction,
  PynFeatureGrid,
  PynHero,
  PynModeText,
  PynSection,
  PynViewAction,
} from '@avalon-initiative/pyn-common-ui'
import type { FeatureItem } from '@avalon-initiative/pyn-common-ui'
import { computed } from 'vue'
import { I18nT } from '../state/i18n-text.state'
import { useT } from '../state/i18n.state'
import { COMMUNITY_FILES, PLATFORM_PATH, REPOSITORIES, SITE_LINKS } from '../state/site.state'

const { t } = useT()

// Static copy only: the page makes no API call, so it renders on a private server too.
const principles = computed<FeatureItem[]>(() => [
  {
    title: t('aboutView.principles.locksFirst.title'),
    icon: 'lock',
    body: t('aboutView.principles.locksFirst.body'),
  },
  {
    title: t('aboutView.principles.ownEngine.title'),
    icon: 'code',
    body: t('aboutView.principles.ownEngine.body'),
  },
  {
    title: t('aboutView.principles.openSource.title'),
    icon: 'book',
    body: t('aboutView.principles.openSource.body'),
  },
  {
    title: t('aboutView.principles.ownServer.title'),
    icon: 'database',
    body: t('aboutView.principles.ownServer.body'),
  },
  {
    title: t('aboutView.principles.vsCode.title'),
    href: SITE_LINKS.extension,
    icon: 'link',
    body: t('aboutView.principles.vsCode.body'),
  },
  {
    title: t('aboutView.principles.extensions.title'),
    icon: 'link',
    body: t('aboutView.principles.extensions.body'),
    later: true,
  },
])
</script>

<template>
  <PynHero :eyebrow="t('aboutView.hero.eyebrow')" :lede="t('aboutView.hero.lede')">
    <template #heading>
      <I18nT keypath="aboutView.hero.heading">
        <template #merge>
          <PynModeText mode="shared">{{ t('aboutView.hero.merge') }}</PynModeText>
        </template>
        <template #lock>
          <PynModeText mode="exclusive">{{ t('aboutView.hero.lock') }}</PynModeText>
        </template>
      </I18nT>
    </template>
    <template #actions>
      <PynButton :href="PLATFORM_PATH" size="lg" :label="t('aboutView.hero.platform')" />
      <PynButton
        :href="SITE_LINKS.docs"
        size="lg"
        variant="secondary"
        :label="t('aboutView.hero.docs')"
      />
    </template>
  </PynHero>
  <PynSection :heading="t('aboutView.principles.heading')" subtle>
    <PynFeatureGrid :items="principles" />
  </PynSection>
  <PynSection
    :heading="t('aboutView.repositories.heading')"
    :lede="t('aboutView.repositories.lede')"
  >
    <template #actions>
      <PynViewAction v-for="repo in REPOSITORIES" :key="repo.href" :href="repo.href">
        {{ repo.label }}
      </PynViewAction>
    </template>
  </PynSection>
  <PynSection :heading="t('aboutView.community.heading')" :lede="t('aboutView.community.lede')">
    <template #actions>
      <PynViewAction v-for="file in COMMUNITY_FILES" :key="file.href" :href="file.href">
        {{ file.label }}
      </PynViewAction>
    </template>
  </PynSection>
  <PynCallToAction :heading="t('aboutView.start.heading')" :lede="t('aboutView.start.lede')">
    <template #actions>
      <PynButton
        :href="SITE_LINKS.gettingStarted"
        size="lg"
        :label="t('aboutView.start.getStarted')"
      />
      <PynButton
        :href="SITE_LINKS.explore"
        size="lg"
        variant="secondary"
        :label="t('aboutView.start.explore')"
      />
    </template>
  </PynCallToAction>
</template>
