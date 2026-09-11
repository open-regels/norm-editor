<template>
   <div class="row">
    <template v-for="panel in panels">
      <!-- <template v-if="panel.expanded"> -->
        <!-- if panel is not the only one expanded, and has a max width, apply the max width -->
        <div :class="panel.col">
            
          <!-- this part scrolls -->
          <div class="scroll" style="height: 100vh;">

            <div class="row items-center q-px-xs bg-primary">
              <q-btn round flat text-color="white" size="sm" :icon="panel.icon"></q-btn>
              <div class="text-white">{{ panel.label }}</div>
            </div>
            <component :is="panel.component" />
          </div>
        </div>
    </template>
  </div>
</template>

<script>
import { markRaw } from 'vue' //to prevent components from becoming reactive
//use component from interpretation view to list all frames
import FrameListView from "../interpretation/FrameListView.vue";
import VisualizationPanel from './VisualizationPanel.vue';

export default {
  name: "InterpretationView",
  components: {
    FrameListView,
    VisualizationPanel
  },
  //icons from https://pictogrammers.com/library/mdi/
  data: () => ({
    panels: [
      {
        label: "Frames",
        component: markRaw(FrameListView),
        expanded: false,
        icon: 'mdi-format-list-bulleted-square',
        col: 'col-sm-3'
      },
      {
        label: "Network",
        component: markRaw(VisualizationPanel),
        expanded: true,
        icon: 'mdi-file-tree',
        col: 'col-sm-9'
      },
    ]
  }),
};
</script>