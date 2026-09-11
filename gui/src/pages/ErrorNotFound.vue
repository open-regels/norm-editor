<template>
  <div class="fullscreen bg-primary text-white text-center q-pa-md flex flex-center">
    <div>
      <div class="not-found-eyebrow">404 · Not found</div>

      <div class="not-found-title">Oops. Nothing here…</div>

      <q-btn
        class="q-mt-xl"
        color="accent"
        unelevated
        to="/"
        label="Go home"
        icon-right="mdi-arrow-right"
        no-caps
      />
    </div>
  </div>
</template>

<script setup>
//
</script>

<style scoped>
.not-found-eyebrow {
  font-family: var(--iou-mono);
  font-size: 14px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.72;
}
.not-found-title {
  margin-top: 12px;
  font-size: 44px;
  font-weight: 300;
  line-height: 1.2;
  letter-spacing: -0.01em;
}
</style>
