<template>
  <q-layout view="hHh lpR fFf">
    <StateView />
    <q-header  bordered class="bg-white text-primary">
      <NavigationBar />
    </q-header>
    <q-page-container>
      <router-view />
    </q-page-container>
  </q-layout>
  <TaskRetrieval />
  
</template>

<script setup>
import NavigationBar from '../components/NavigationBar.vue'
import TaskRetrieval from '../components/TaskRetrieval.vue'
import StateView from '../components/StateView.vue'
</script>
