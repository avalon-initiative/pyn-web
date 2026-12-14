<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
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
import { useHashScroll } from '../state/hash.state'
import { SITE_LINKS } from '../state/site.state'

useHashScroll(() => true)

// Static copy only: the page makes no API call, so it renders on a private server too.
const heroLede =
  'PYN is version control for people and coding agents working on code that lives next to art, audio and other files nothing can merge. ' +
  'Text is merged as usual; a binary is locked by the one person or agent working on it, and the server enforces it.'

const agentPoints = [
  'Read only by default: you choose the repositories and what each agent may do',
  'Never more access than you have; take over a lock or revoke an agent at any time',
  'Works with any agent that can run commands in a terminal',
  'Commits stay yours, with no agent label added',
]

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

const featureItems: FeatureItem[] = [
  {
    title: 'Locks with leases',
    icon: 'lock',
    body: 'pyn lock gives one person or agent a file until they push or unlock it. Every lock has a lease, so a forgotten one ends by itself instead of blocking the team.',
  },
  {
    title: 'History you can verify',
    icon: 'shield',
    body: 'Every revision and every audit event carries a hash chained to the one before it, so any change to the past can be found.',
  },
  {
    title: 'Familiar commands',
    icon: 'code',
    body: 'clone, add, commit, push, branch and merge work the way you expect. Underneath is PYN’s own storage, diff, merge, locking and protocol: it never runs git or loads a git library.',
  },
  {
    title: 'Large files',
    icon: 'database',
    body: 'Big binaries are streamed and stored in chunks, so art, audio and builds live in the same repository as the code.',
  },
  {
    title: 'Organizations and access',
    icon: 'users',
    body: 'Organizations, teams and per-repository roles decide who can read, write and lock, and the server enforces every one.',
  },
  {
    title: 'Built-in CI',
    icon: 'check',
    body: 'Checks that run on every push, from the same server that holds the code.',
    later: true,
  },
]

const workflowSteps: WorkflowStep[] = [
  {
    title: 'Clone',
    body: 'Get a work tree. Exclusive files arrive read-only until you lock them.',
    lines: ['pyn clone acme/skyrunner', 'cd skyrunner'],
  },
  {
    title: 'Lock',
    body: 'Take the file before you open it. If someone holds it, PYN says who and until when.',
    lines: ['pyn lock art/hero.psd'],
  },
  {
    title: 'Edit',
    body: 'Work in any tool. Nobody else can push a change to the file while you hold the lock.',
    lines: ['# Work as usual', 'pyn status'],
  },
  {
    title: 'Commit',
    body: 'Commit and push. Publishing releases your lock.',
    lines: ['pyn add art/hero.psd', 'pyn commit -m "New hero art"', 'pyn push'],
  },
]

const installLines = [
  'curl -fsSL https://raw.githubusercontent.com/avalon-initiative/pyn/main/scripts/install.sh | bash',
]

const installPoints = [
  'Ubuntu or Debian, on a virtual machine or in a container',
  'Docker, or a native systemd service with PostgreSQL',
  'Checks its configuration before it starts anything',
]
</script>

<template>
  <PynHero eyebrow="Version control, built from the ground up" :lede="heroLede">
    <template #heading>
      <PynModeText mode="shared">Merge</PynModeText> what can be merged,
      <PynModeText mode="exclusive">lock</PynModeText> what shouldn't be.
    </template>
    <template #actions>
      <PynButton href="#install" size="lg" label="Get started" />
      <PynButton :href="SITE_LINKS.docs" size="lg" variant="secondary" label="Read the docs" />
    </template>
  </PynHero>
  <PynFeatureSection
    id="agents"
    eyebrow="Coding agents"
    heading="Give every coding agent its own locks"
    lede="Run several agents on one repository, beside your team. Each has a token, a folder and locks of its own. Telling an agent not to touch a file is an instruction; a lock is enforced by the server."
  >
    <PynChecklist :items="agentPoints" />
    <template #actions>
      <PynButton :href="SITE_LINKS.agents" label="Set up an agent" />
    </template>
    <template #media>
      <PynViewStack>
        <PynWindow heading="agent-1">
          <PynCommandBlock :lines="agentOneLines" prompt label="agent-1 takes a lock" />
        </PynWindow>
        <PynWindow heading="agent-2">
          <PynCommandBlock :lines="agentTwoLines" prompt label="agent-2 is refused" />
        </PynWindow>
      </PynViewStack>
    </template>
  </PynFeatureSection>
  <PynFeatureSection
    eyebrow="Policy"
    heading="Shared or exclusive, path by path"
    lede="One versioned file, .pyn/pyn.toml, says which paths are merged and which are locked. The server checks it on every push, so the rule holds for every client."
  >
    <PynModeExplainer :policy="policy" :paths="modePaths" />
  </PynFeatureSection>
  <PynSection heading="Built for teams that mix code and art" subtle>
    <PynFeatureGrid :items="featureItems" />
  </PynSection>
  <PynSection
    heading="Lock, edit, push"
    lede="The commands are familiar, and pyn lock comes first. PYN is built from the ground up with its own storage, diff, merge, locking and protocol; it never runs git or loads a git library."
  >
    <PynWorkflowStrip :steps="workflowSteps" label="Working on a locked file" />
  </PynSection>
  <PynInstallBlock
    id="install"
    eyebrow="Your server"
    heading="Self-host in minutes"
    lede="One script installs the server and the web app on your own machine and sets up the pyn command."
    :lines="installLines"
    :points="installPoints"
  >
    <template #actions>
      <PynViewAction :href="SITE_LINKS.install">Read the install guide</PynViewAction>
    </template>
  </PynInstallBlock>
  <PynCallToAction
    heading="Keep your code and your art in one repository"
    lede="PYN is open source under the Apache 2.0 license. Run your own server and start with pyn lock."
  >
    <template #actions>
      <PynButton :href="SITE_LINKS.gettingStarted" size="lg" label="Get started" />
      <PynButton :href="SITE_LINKS.source" size="lg" variant="secondary" label="View the source" />
    </template>
  </PynCallToAction>
</template>
