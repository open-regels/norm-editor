<template>
  <div class="changelog q-pa-md">
    <div class="text-h5 row items-center q-mb-md">
      <q-icon name="mdi-history" size="sm" class="q-mr-sm" />
      Changelog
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
      <!-- component versions -->
      <div v-if="hasVersions" class="q-mb-lg">
        <div class="text-subtitle2 text-grey-7 q-mb-xs">Component versions</div>
        <div class="row q-gutter-xs">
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

      <!-- releases -->
      <q-list separator>
        <q-expansion-item
          v-for="(release, i) in releases"
          :key="release.version"
          :default-opened="i === 0"
        >
          <template v-slot:header>
            <q-item-section avatar>
              <q-badge :color="release.version === 'Unreleased' ? 'orange' : 'primary'">
                {{ release.version }}
              </q-badge>
            </q-item-section>
            <q-item-section>
              <q-item-label class="text-weight-medium">{{ release.version }}</q-item-label>
              <q-item-label caption>
                {{ formatDate(release.date) }} · {{ release.commits.length }} commit{{
                  release.commits.length === 1 ? '' : 's'
                }}
              </q-item-label>
            </q-item-section>
          </template>

          <q-card flat>
            <q-card-section class="q-pt-none">
              <div v-for="group in orderedGroups(release)" :key="group.type" class="q-mb-md">
                <div class="row items-center q-mb-xs">
                  <q-icon
                    :name="group.meta.icon"
                    :color="group.meta.color"
                    size="xs"
                    class="q-mr-xs"
                  />
                  <span class="text-weight-medium">{{ group.meta.label }}</span>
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
            </q-card-section>
          </q-card>
        </q-expansion-item>
      </q-list>

      <div v-if="generatedAt" class="text-caption text-grey-6 q-mt-md">
        Generated {{ formatDate(generatedAt) }}
      </div>
    </template>
  </div>
</template>

<script>
// Order and presentation for Conventional Commit types. Unknown types fall back
// to `other` and are appended at the end.
const TYPE_META = {
  feat: { label: 'Features', icon: 'mdi-star-plus-outline', color: 'green' },
  fix: { label: 'Bug fixes', icon: 'mdi-bug-outline', color: 'red' },
  perf: { label: 'Performance', icon: 'mdi-speedometer', color: 'purple' },
  refactor: { label: 'Refactors', icon: 'mdi-wrench-outline', color: 'blue-grey' },
  docs: { label: 'Documentation', icon: 'mdi-file-document-outline', color: 'blue' },
  test: { label: 'Tests', icon: 'mdi-test-tube', color: 'teal' },
  build: { label: 'Build', icon: 'mdi-hammer', color: 'brown' },
  ci: { label: 'CI', icon: 'mdi-infinity', color: 'indigo' },
  style: { label: 'Styling', icon: 'mdi-palette-outline', color: 'pink' },
  chore: { label: 'Chores', icon: 'mdi-broom', color: 'grey' },
  other: { label: 'Other changes', icon: 'mdi-source-commit', color: 'grey-7' },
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
.changelog-list {
  margin: 0;
  padding-left: 1.2rem;
}
.changelog-list li {
  margin-bottom: 2px;
  line-height: 1.4;
}
.commit-hash {
  font-size: 0.8em;
  color: #888;
  margin-left: 4px;
}
</style>
