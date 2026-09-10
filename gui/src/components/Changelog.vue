<template>
  <div class="changelog q-pa-md">
    <!-- header box: title, repo link, description, component versions -->
    <div class="cl-header q-mb-lg">
      <div class="cl-header-top">
        <div class="cl-header-title">
          <q-icon name="mdi-history" size="28px" class="cl-header-icon" />
          <div>
            <div class="cl-h2">Norm Editor — Changelog</div>
            <div class="cl-sub">Complete history of features, fixes and improvements</div>
            <div v-if="latestCommit" class="cl-sub cl-latest-commit">
              Latest commit
              <code class="cl-latest-hash" :title="latestCommit.hash">{{
                latestCommit.shortHash
              }}</code>
            </div>
          </div>
        </div>
        <a
          class="cl-repo"
          href="https://git.open-regels.nl/regels/editor"
          target="_blank"
          rel="noopener noreferrer"
          title="View on GitLab"
        >
          <q-icon name="mdi-gitlab" size="18px" />
          <span>GitLab</span>
        </a>
      </div>

      <div class="cl-header-docs">
        <div class="cl-docs-title">A RONL Initiative</div>
        <p class="cl-docs-text">
          The Norm Editor lets you create interpretations of sources of norms in FLINT in a
          user-friendly, interactive way.
        </p>

        <!-- component versions -->
        <div v-if="hasVersions" class="cl-versions">
          <span class="cl-versions-label">Component versions</span>
          <div class="cl-versions-chips">
            <q-chip
              v-for="(v, name) in versions"
              :key="name"
              dense
              square
              color="primary"
              text-color="white"
            >
              {{ name }}&nbsp;<span class="text-weight-bold">{{ v }}</span>
            </q-chip>
          </div>
        </div>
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
                <span class="status-pill">{{ releaseStatus(release).label }}</span>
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
                    <code class="commit-hash">{{ c.shortHash }}</code>
                    <span class="text-grey-6"> — {{ c.author }}</span>
                  </li>
                </ul>
              </div>
            </div>
          </q-expansion-item>
        </div>
      </div>

      <div v-if="generatedAt" class="text-caption text-grey-6 q-mt-md">
        Generated {{ formatDate(generatedAt) }}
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

export default {
  name: 'Changelog',
  props: {
    // where to fetch the generated changelog from (served from gui/public)
    src: {
      type: String,
      default: '/changelog.json',
    },
  },
  data: () => ({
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
    typeMeta(type) {
      return TYPE_META[type] || TYPE_META.other
    },
    // an "Unreleased" bucket is pending work; anything tagged is a shipped release
    releaseStatus(release) {
      return release.version === 'Unreleased'
        ? { key: 'unreleased', label: 'Unreleased' }
        : { key: 'released', label: 'Released' }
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
/* header box */
.cl-header {
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  border-radius: 8px;
  padding: 20px;
}
.cl-header-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.cl-header-title {
  display: flex;
  align-items: center;
  gap: 12px;
}
.cl-header-icon {
  color: #2563eb;
}
.cl-h2 {
  font-size: 1.4rem;
  font-weight: 700;
  color: #1f2937;
  line-height: 1.2;
}
.cl-sub {
  font-size: 0.8rem;
  color: #6b7280;
  margin-top: 2px;
}
.cl-repo {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  background: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  color: #374151;
  font-size: 0.85rem;
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
  transition: color 0.15s, background 0.15s;
}
.cl-repo:hover {
  color: #ea580c;
  background: #fff7ed;
}
.cl-header-docs {
  border-top: 1px solid #bfdbfe;
  padding-top: 12px;
  text-align: left;
  color: #374151;
  font-size: 0.85rem;
}
.cl-docs-title {
  font-weight: 600;
  color: #1f2937;
  margin-bottom: 4px;
}
.cl-docs-text {
  margin: 0;
}
.cl-versions {
  margin-top: 12px;
}
.cl-versions-label {
  display: block;
  font-size: 0.75rem;
  color: #6b7280;
  margin-bottom: 4px;
}
.cl-versions-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

/* release cards */
.release-card {
  background: #ffffff;
  border: 1px solid #e5e7eb;
  border-left-width: 4px;
  border-radius: 8px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  margin-bottom: 14px;
  overflow: hidden;
}
.status-unreleased {
  border-left-color: #f59e0b;
}
.status-released {
  border-left-color: #22c55e;
}
.release-title {
  font-size: 1.15rem;
  font-weight: 700;
  color: #1f2937;
}
.status-pill {
  padding: 3px 12px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 600;
}
.status-unreleased .status-pill {
  background: #fef3c7;
  color: #92400e;
}
.status-released .status-pill {
  background: #dcfce7;
  color: #166534;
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
}
.changelog-list li {
  margin-bottom: 3px;
  line-height: 1.4;
}
.cl-latest-commit {
  display: flex;
  align-items: center;
  gap: 4px;
}
.cl-latest-hash {
  font-family: monospace;
  color: #374151;
}
.commit-hash {
  font-size: 0.8em;
  color: #888;
  margin-left: 4px;
}
</style>
