<script setup lang="ts">
import {
  PynButton,
  PynCallToAction,
  PynChecklist,
  PynCommandBlock,
  PynFeatureGrid,
  PynFeatureSection,
  PynHero,
  PynInstallBlock,
  PynModeExplainer,
  PynModeText,
  PynSection,
  PynViewAction,
  PynViewStack,
  PynWindow,
  PynWorkflowStrip,
} from '@avalon-initiative/pyn-common-ui'
import type {
  CommandLine,
  FeatureItem,
  ModePath,
  WorkflowStep,
} from '@avalon-initiative/pyn-common-ui'
import { computed } from 'vue'
import { useHashScroll } from '../state/hash.state'
import { I18nT } from '../state/i18n-text.state'
import { useT } from '../state/i18n.state'
import { SITE_LINKS } from '../state/site.state'

const { t } = useT()

useHashScroll(() => true)

// Static copy only: the page makes no API call, so it renders on a private server too.
const agentPoints = computed(() => [
  t('platformView.agents.points.choose'),
  t('platformView.agents.points.limits'),
  t('platformView.agents.points.anyAgent'),
  t('platformView.agents.points.commits'),
])

// The agents' names, shown as they are.
const AGENT_ONE = 'agent-1'
const AGENT_TWO = 'agent-2'

const agentOneLines: CommandLine[] = [
  { kind: 'prompt', text: 'pyn lock db/migrations/002_orders.sql' },
  { kind: 'success', text: 'locked db/migrations/002_orders.sql until Dec 13 2026 22:34' },
]

const agentTwoLines: CommandLine[] = [
  { kind: 'prompt', text: 'pyn lock db/migrations/002_orders.sql' },
  // One message, wrapped to fit.
  { kind: 'error', text: 'fatal: lock_held (409): db/migrations/002_orders.sql' },
  { kind: 'error', text: 'is locked by agent-1 until Dec 13 2026 22:34' },
]

const policy = `[meta]
default = "shared"

[exclusive]
paths = [
  "art/",
  "**/*.psd",
  "**/*.fbx",
]

[shared]
paths = ["src/", "docs/"]
`

const modePaths: ModePath[] = [
  { path: 'src/player/movement.rs', mode: 'shared' },
  { path: 'docs/level-design.md', mode: 'shared' },
  { path: 'art/hero.psd', mode: 'exclusive', lockedBy: 'alice' },
  { path: 'art/ui/menu.png', mode: 'exclusive' },
  { path: 'models/ship.fbx', mode: 'exclusive' },
]

const featureItems = computed<FeatureItem[]>(() => [
  {
    title: t('platformView.features.leases.title'),
    icon: 'lock',
    body: t('platformView.features.leases.body'),
  },
  {
    title: t('platformView.features.history.title'),
    icon: 'shield',
    body: t('platformView.features.history.body'),
  },
  {
    title: t('platformView.features.commands.title'),
    icon: 'code',
    body: t('platformView.features.commands.body'),
  },
  {
    title: t('platformView.features.largeFiles.title'),
    icon: 'database',
    body: t('platformView.features.largeFiles.body'),
  },
  {
    title: t('platformView.features.access.title'),
    icon: 'users',
    body: t('platformView.features.access.body'),
  },
  {
    title: t('platformView.features.ci.title'),
    icon: 'check',
    body: t('platformView.features.ci.body'),
    later: true,
  },
])

const workflowSteps = computed<WorkflowStep[]>(() => [
  {
    title: t('platformView.workflow.clone.title'),
    body: t('platformView.workflow.clone.body'),
    lines: ['pyn clone acme/skyrunner', 'cd skyrunner'],
  },
  {
    title: t('platformView.workflow.lock.title'),
    body: t('platformView.workflow.lock.body'),
    lines: ['pyn lock art/hero.psd'],
  },
  {
    title: t('platformView.workflow.edit.title'),
    body: t('platformView.workflow.edit.body'),
    lines: ['# Work as usual', 'pyn status'],
  },
  {
    title: t('platformView.workflow.commit.title'),
    body: t('platformView.workflow.commit.body'),
    lines: ['pyn add art/hero.psd', 'pyn commit -m "New hero art"', 'pyn push'],
  },
])

const installLines = [
  'curl -fsSL https://raw.githubusercontent.com/avalon-initiative/pyn/main/scripts/install.sh | bash',
]

const installPoints = computed(() => [
  t('platformView.install.points.platforms'),
  t('platformView.install.points.services'),
  t('platformView.install.points.checks'),
])
</script>

<template>
  <PynHero :eyebrow="t('platformView.hero.eyebrow')" :lede="t('platformView.hero.lede')">
    <template #heading>
      <I18nT keypath="platformView.hero.heading">
        <template #merge>
          <PynModeText mode="shared">{{ t('platformView.hero.merge') }}</PynModeText>
        </template>
        <template #lock>
          <PynModeText mode="exclusive">{{ t('platformView.hero.lock') }}</PynModeText>
        </template>
      </I18nT>
    </template>
    <template #actions>
      <PynButton href="#install" size="lg" :label="t('platformView.hero.start')" />
      <PynButton
        :href="SITE_LINKS.docs"
        size="lg"
        variant="secondary"
        :label="t('platformView.hero.docs')"
      />
    </template>
  </PynHero>
  <PynFeatureSection
    id="agents"
    :eyebrow="t('platformView.agents.eyebrow')"
    :heading="t('platformView.agents.heading')"
    :lede="t('platformView.agents.lede')"
  >
    <PynChecklist :items="agentPoints" />
    <template #actions>
      <PynButton :href="SITE_LINKS.agents" :label="t('platformView.agents.setUp')" />
    </template>
    <template #media>
      <PynViewStack>
        <PynWindow :heading="AGENT_ONE">
          <PynCommandBlock
            :lines="agentOneLines"
            prompt
            :label="t('platformView.agents.takes', { agent: AGENT_ONE })"
          />
        </PynWindow>
        <PynWindow :heading="AGENT_TWO">
          <PynCommandBlock
            :lines="agentTwoLines"
            prompt
            :label="t('platformView.agents.refused', { agent: AGENT_TWO })"
          />
        </PynWindow>
      </PynViewStack>
    </template>
  </PynFeatureSection>
  <PynFeatureSection
    :eyebrow="t('platformView.policy.eyebrow')"
    :heading="t('platformView.policy.heading')"
    :lede="t('platformView.policy.lede')"
  >
    <PynModeExplainer :policy="policy" :paths="modePaths" />
  </PynFeatureSection>
  <PynSection :heading="t('platformView.features.heading')" subtle>
    <PynFeatureGrid :items="featureItems" />
  </PynSection>
  <PynSection :heading="t('platformView.workflow.heading')" :lede="t('platformView.workflow.lede')">
    <PynWorkflowStrip :steps="workflowSteps" :label="t('platformView.workflow.label')" />
  </PynSection>
  <PynInstallBlock
    id="install"
    :eyebrow="t('platformView.install.eyebrow')"
    :heading="t('platformView.install.heading')"
    :lede="t('platformView.install.lede')"
    :lines="installLines"
    :points="installPoints"
  >
    <template #actions>
      <PynViewAction :href="SITE_LINKS.install">
        {{ t('platformView.install.guide') }}
      </PynViewAction>
    </template>
  </PynInstallBlock>
  <PynCallToAction :heading="t('platformView.start.heading')" :lede="t('platformView.start.lede')">
    <template #actions>
      <PynButton
        :href="SITE_LINKS.gettingStarted"
        size="lg"
        :label="t('platformView.start.start')"
      />
      <PynButton
        :href="SITE_LINKS.source"
        size="lg"
        variant="secondary"
        :label="t('platformView.start.source')"
      />
    </template>
  </PynCallToAction>
</template>
