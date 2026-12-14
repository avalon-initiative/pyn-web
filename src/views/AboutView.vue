<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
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
import { COMMUNITY_FILES, PLATFORM_PATH, REPOSITORIES, SITE_LINKS } from '../state/site.state'

// Static copy only: the page makes no API call, so it renders on a private server too.
const heroLede =
  'PYN is version control for people and coding agents working on code that lives next to art, audio and other files nothing can merge. ' +
  'Files that merge are shared; files that cannot are locked by one holder at a time, and the server enforces it.'

const principles: FeatureItem[] = [
  {
    title: 'Locks first',
    icon: 'lock',
    body: 'pyn lock gives one person or agent a file until they push or unlock it, with a lease so a forgotten lock ends by itself. Each coding agent gets locks of its own, enforced by the server. One versioned file, .pyn/pyn.toml, says which paths are shared and which are exclusive.',
  },
  {
    title: 'Built from the ground up',
    icon: 'code',
    body: 'PYN has its own storage, diff, merge, locking and protocol. The commands are familiar, but it never runs git or loads a git library.',
  },
  {
    title: 'Open source, built in the open',
    icon: 'book',
    body: 'PYN is open source under the Apache 2.0 license: the server, the pyn command, the web app and the component library it is built on. Work, decisions and the roadmap are public GitHub issues, so anyone can see what is planned and why.',
  },
  {
    title: 'Runs on your server',
    icon: 'database',
    body: 'One script installs the server and the web app on a machine you choose, so your repositories stay where you put them.',
  },
  {
    title: 'VS Code extension',
    href: SITE_LINKS.extension,
    icon: 'link',
    body: 'Lock, commit and push from the editor, through the pyn command. Get it from the Visual Studio Marketplace.',
  },
  {
    title: 'Engine and content-tool extensions',
    icon: 'link',
    body: 'Lock and publish from game engines and content tools, through the pyn command.',
    later: true,
  },
]
</script>

<template>
  <PynHero eyebrow="About PYN" :lede="heroLede">
    <template #heading>
      <PynModeText mode="shared">Merge</PynModeText> what can be merged,
      <PynModeText mode="exclusive">lock</PynModeText> what shouldn't be.
    </template>
    <template #actions>
      <PynButton :href="PLATFORM_PATH" size="lg" label="See the platform" />
      <PynButton :href="SITE_LINKS.docs" size="lg" variant="secondary" label="Read the docs" />
    </template>
  </PynHero>
  <PynSection heading="What PYN is" subtle>
    <PynFeatureGrid :items="principles" />
  </PynSection>
  <PynSection
    heading="The repositories"
    lede="PYN is a few public repositories under the Avalon Initiative organization on GitHub: pyn holds the server, the pyn command and the documentation, pyn-web the web app, pyn-common-ui the component library, and pyn-extensions the editor and engine integrations."
  >
    <template #actions>
      <PynViewAction v-for="repo in REPOSITORIES" :key="repo.href" :href="repo.href">
        {{ repo.label }}
      </PynViewAction>
    </template>
  </PynSection>
  <PynSection
    heading="Community"
    lede="Questions, reports and contributions are welcome. These files apply to every PYN repository."
  >
    <template #actions>
      <PynViewAction v-for="file in COMMUNITY_FILES" :key="file.href" :href="file.href">
        {{ file.label }}
      </PynViewAction>
    </template>
  </PynSection>
  <PynCallToAction
    heading="Start with pyn lock"
    lede="Read the getting started guide, run your own server, or browse the repositories here."
  >
    <template #actions>
      <PynButton :href="SITE_LINKS.gettingStarted" size="lg" label="Get started" />
      <PynButton
        :href="SITE_LINKS.explore"
        size="lg"
        variant="secondary"
        label="Explore repositories"
      />
    </template>
  </PynCallToAction>
</template>
