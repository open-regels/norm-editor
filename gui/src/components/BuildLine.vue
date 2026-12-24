<template>
  <!-- where this is, which release, which build of it -->
  <div class="build-line">
    <a class="build-line__host" :href="origin">{{ host }}</a>
    <template v-if="line">
      <span v-if="line.release"> · {{ line.release }}</span>
      <span v-if="line.label"> · {{ line.label }}</span>
      <template v-if="line.build">
        <span> · build </span>
        <a
          :href="line.build.commitUrl"
          :title="line.build.sha"
          target="_blank"
          rel="noopener noreferrer"
          >{{ line.build.shortSha }}</a
        >
        <span> · </span>
        <a
          :href="line.build.runUrl"
          title="GitHub Actions run that built this version"
          target="_blank"
          rel="noopener noreferrer"
          >#{{ line.build.run }}</a
        >
      </template>
    </template>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { buildLine } from 'src/helpers/repository'

// Acceptance and production run the same image, so only the browser knows which
// of the two this is.
const { origin, host } = window.location
const line = ref(null)

onMounted(async () => {
  let changelog = null
  try {
    const response = await fetch('/changelog.json', { cache: 'no-cache' })
    // The development server answers a missing file with the HTML of the app,
    // which is not JSON either.
    if (response.ok) changelog = await response.json()
  } catch {
    // buildLine says what is known without it
  }
  line.value = buildLine(changelog, { dev: Boolean(process.env.DEV) })
})
</script>

<style scoped>
.build-line {
  min-width: 0;
  overflow: hidden;
  color: rgba(255, 255, 255, 0.8);
  font-family: var(--iou-mono);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: pre;
}
.build-line a {
  color: inherit;
  text-decoration: none;
}
.build-line a:hover {
  color: #ffffff;
}
.build-line a:hover,
.build-line a.build-line__host {
  text-decoration: underline;
}
</style>
