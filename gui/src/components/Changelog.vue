<template>
  <div class="changelog q-pa-md">
    <!-- page heading: title, latest commit, repo link -->
    <div class="cl-page-head q-mb-md">
      <div>
        <div class="iou-h1">Norm Editor — Changelog</div>
        <div class="cl-sub">Complete history of features, fixes and improvements</div>
        <div v-if="latestCommit" class="cl-sub cl-latest-commit">
          Latest commit
          <a
            class="cl-hash"
            :href="commitUrl(latestCommit.hash)"
            target="_blank"
            rel="noopener noreferrer"
            :title="latestCommit.hash"
            >{{ latestCommit.shortHash }}</a
          >
        </div>
      </div>
      <a
        class="cl-repo"
        :href="repoUrl"
        target="_blank"
        rel="noopener noreferrer"
        title="View on GitLab"
      >
        <q-icon name="mdi-gitlab" size="18px" />
        <span>GitLab</span>
      </a>
    </div>

    <!-- status box, modelled on the "Documentation Status" admonition -->
    <div class="iou-admonition q-mb-lg">
      <div class="iou-admonition__title">
        <q-icon name="mdi-information" size="18px" />
        <span v-if="generatedAt">Changelog generated on {{ formatDate(generatedAt) }}</span>
        <span v-else>A RONL Initiative</span>
      </div>
      <div class="iou-admonition__body">
        <p class="cl-docs-text">
          A RONL initiative. The Norm Editor lets you create interpretations of sources of norms
          in FLINT in a user-friendly, interactive way.
          <template v-if="hasVersions">
            The table below records the component versions this changelog was generated from.
          </template>
        </p>

        <!-- component versions -->
        <table v-if="hasVersions" class="iou-table cl-versions">
          <thead>
            <tr>
              <th>Component</th>
              <th>Version</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(v, name) in versions" :key="name">
              <td>{{ name }}</td>
              <td><code class="iou-code">{{ v }}</code></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- loading -->
    <div v-if="loading" class="row items-center q-gutter-sm text-grey">
      <q-spinner size="sm" /> Loading changelog…
    </div>

    <!-- error -->
    <q-banner v-else-if="error" class="bg-red-1 text-red-9" rounded>
      <template v-slot:avatar>
        <q-icon name="mdi-alert-circle-outline" color="negative" />
      </template>
      {{ error }}
    </q-banner>

    <template v-else>
      <!-- releases -->
      <div class="cl-releases">
        <div
          v-for="(release, i) in releases"
          :key="release.version"
          class="release-card"
          :class="`status-${releaseStatus(release).key}`"
        >
          <q-expansion-item :default-opened="i === 0" header-class="release-header">
            <template v-slot:header>
              <q-item-section>
                <q-item-label class="release-title">Version {{ release.version }}</q-item-label>
                <q-item-label caption>
                  {{ formatDate(release.date) }} · {{ release.commits.length }} commit{{
                    release.commits.length === 1 ? '' : 's'
                  }}
                </q-item-label>
              </q-item-section>
              <q-item-section side>
                <span class="iou-badge" :class="`iou-badge--${releaseStatus(release).badge}`">{{
                  releaseStatus(release).label
                }}</span>
              </q-item-section>
            </template>

            <div class="release-body">
              <div v-for="group in orderedGroups(release)" :key="group.type" class="cl-section">
                <div class="cl-section-head">
                  <span class="cl-section-emoji">{{ group.meta.emoji }}</span>
                  <span class="cl-section-title" :style="{ color: group.meta.color }">
                    {{ group.meta.label }}
                  </span>
                </div>
                <ul class="changelog-list">
                  <li v-for="c in group.commits" :key="c.hash">
                    <span v-if="c.scope" class="text-weight-medium">{{ c.scope }}: </span>
                    {{ c.description }}
                    <q-badge
                      v-if="c.breaking"
                      color="negative"
                      label="breaking"
                      class="q-ml-xs"
                    />
                    <a
                      class="cl-hash commit-hash"
                      :href="commitUrl(c.hash)"
                      target="_blank"
                      rel="noopener noreferrer"
                      >{{ c.shortHash }}</a
                    >
                    <span class="text-grey-6"> — {{ c.author }}</span>
                  </li>
                </ul>
              </div>
            </div>
          </q-expansion-item>
        </div>
      </div>

    </template>
  </div>
</template>

<script>
// Order and presentation for Conventional Commit types. Unknown types fall back
// to `other` and are appended at the end. `color` is a CSS color used for the
// section title; `emoji` heads each section (matching the ttl-editor style).
const TYPE_META = {
  feat: { label: 'Features', emoji: '✨', color: '#16a34a' },
  fix: { label: 'Bug fixes', emoji: '🐛', color: '#dc2626' },
  perf: { label: 'Performance', emoji: '⚡', color: '#9333ea' },
  refactor: { label: 'Refactors', emoji: '🔧', color: '#475569' },
  docs: { label: 'Documentation', emoji: '📚', color: '#2563eb' },
  test: { label: 'Tests', emoji: '🧪', color: '#0d9488' },
  build: { label: 'Build', emoji: '🔨', color: '#92400e' },
  ci: { label: 'CI', emoji: '♾️', color: '#4f46e5' },
  style: { label: 'Styling', emoji: '🎨', color: '#db2777' },
  chore: { label: 'Chores', emoji: '🧹', color: '#6b7280' },
  other: { label: 'Other changes', emoji: '📝', color: '#4b5563' },
}
const TYPE_ORDER = [
  'feat',
  'fix',
  'perf',
  'refactor',
  'docs',
  'test',
  'build',
  'ci',
  'style',
  'chore',
  'other',
]

// commit hashes and the repo button link here
const REPO_URL = 'https://git.open-regels.nl/regels/editor'

export default {
  // eslint-disable-next-line vue/multi-word-component-names -- TODO: rename component
  name: 'Changelog',
  props: {
    // where to fetch the generated changelog from (served from gui/public)
    src: {
      type: String,
      default: '/changelog.json',
    },
  },
  data: () => ({
    repoUrl: REPO_URL,
    loading: true,
    error: null,
    generatedAt: null,
    versions: {},
    releases: [],
  }),
  computed: {
    hasVersions() {
      return this.versions && Object.keys(this.versions).length > 0
    },
    // releases are newest first, and so are the commits within a release,
    // so the very first commit of the first release is the most recent one
    latestCommit() {
      return this.releases[0]?.commits?.[0] ?? null
    },
  },
  async mounted() {
    try {
      const response = await fetch(this.src)
      if (!response.ok) {
        throw new Error(`Could not load changelog (${response.status})`)
      }
      const data = await response.json()
      this.generatedAt = data.generatedAt ?? null
      this.versions = data.versions ?? {}
      this.releases = Array.isArray(data.releases) ? data.releases : []
    } catch (e) {
      this.error = e.message || 'Failed to load changelog.'
    } finally {
      this.loading = false
    }
  },
  methods: {
    commitUrl(hash) {
      return `${REPO_URL}/-/commit/${hash}`
    },
    typeMeta(type) {
      return TYPE_META[type] || TYPE_META.other
    },
    // an "Unreleased" bucket is pending work; anything tagged is a shipped release
    releaseStatus(release) {
      return release.version === 'Unreleased'
        ? { key: 'unreleased', label: 'Unreleased', badge: 'acc' }
        : { key: 'released', label: 'Released', badge: 'prod' }
    },
    // turn release.changes (an object keyed by type) into an ordered array
    orderedGroups(release) {
      const changes = release.changes || {}
      const present = Object.keys(changes)
      const ordered = [
        ...TYPE_ORDER.filter((t) => present.includes(t)),
        ...present.filter((t) => !TYPE_ORDER.includes(t)),
      ]
      return ordered.map((type) => ({
        type,
        meta: this.typeMeta(type),
        commits: changes[type],
      }))
    },
    formatDate(iso) {
      if (!iso) return ''
      const d = new Date(iso)
      if (isNaN(d)) return iso
      return d.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    },
  },
}
</script>

<style scoped>
/* page heading */
.cl-page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.cl-sub {
  font-size: 0.8rem;
  color: var(--iou-text-light);
  margin-top: 2px;
}
.cl-latest-commit {
  display: flex;
  align-items: center;
  gap: 4px;
}
.cl-repo {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid var(--iou-border);
  border-radius: 2px;
  font-size: 0.8rem;
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
}
.cl-repo:hover {
  background: var(--iou-surface);
}

/* status admonition */
.cl-docs-text {
  margin: 0 0 8px;
}
.cl-versions {
  margin: 4px 0 0;
}

/* commit hashes: mono links, as in the commit column of the documentation table */
.cl-hash {
  font-family: var(--iou-mono);
  font-size: 0.95em;
  text-decoration: none;
}

/* release cards: "What's New" cards with a coloured top border */
.release-card {
  background: #ffffff;
  border: 1px solid var(--iou-text-lightest);
  border-top-width: 4px;
  border-radius: 4px;
  box-shadow: var(--iou-shadow-z1);
  margin-bottom: 14px;
  overflow: hidden;
}
.status-unreleased {
  border-top-color: var(--iou-accent);
}
.status-released {
  border-top-color: var(--iou-primary);
}
.release-title {
  font-size: 1rem;
  font-weight: 700;
  color: var(--iou-text);
}

/* release body sections */
.release-body {
  padding: 0 16px 12px;
}
.cl-section {
  margin-bottom: 16px;
}
.cl-section:last-child {
  margin-bottom: 0;
}
.cl-section-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.cl-section-emoji {
  font-size: 1.1rem;
}
.cl-section-title {
  font-weight: 600;
}
.changelog-list {
  margin: 0;
  padding-left: 1.8rem;
  font-size: 0.85rem;
  line-height: 1.55;
  color: var(--iou-text);
}
.changelog-list li {
  margin-bottom: 3px;
}
.commit-hash {
  font-size: 0.8em;
  margin-left: 4px;
}
</style>
