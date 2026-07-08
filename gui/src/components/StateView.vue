<template>
    <q-btn class="state-view-toggle" :class="{ 'state-view-toggle--open': showDrawer }" round dense elevated
        color="dark" :icon="showDrawer ? 'mdi-bug-outline' : 'mdi-chevron-left'" @click="showDrawer = !showDrawer">
        <q-tooltip anchor="center right" self="center left">
            {{ !showDrawer ? 'Show debug state' : 'Hide debug state' }}
        </q-tooltip>
    </q-btn>

    <q-drawer v-model="showDrawer" side="right" overlay bordered :width="360"
        class="state-view-drawer bg-dark text-white">
        <div class="column full-height no-wrap">
            <div class="row items-center q-px-md q-py-sm state-view-header">
                <q-icon name="mdi-bug-outline" size="20px" class="q-mr-sm" />
                <div class="text-subtitle2">Regel store state</div>
                <q-space />
                <q-btn dense flat round icon="mdi-close" size="sm" @click="showDrawer = false" />
            </div>
            <q-btn dense flat round icon="mdi-close" @click="this.regels.$reset()">Reset State</q-btn>
            <q-separator dark />
            <q-scroll-area class="col">
                <pre class="state-view-content q-pa-sm">{{ refs }}</pre>
            </q-scroll-area>
        </div>
    </q-drawer>
</template>

<script>
import { useRegelStore } from 'src/stores/regel';
import { layoutStore } from 'src/stores/layout';


function getCircularReplacer() {
  const ancestors = [];
  return function (key, value) {
    if (typeof value !== "object" || value === null) {
      return value;
    }
    // `this` is the object that value is contained in,
    // i.e., its direct parent.
    while (ancestors.length > 0 && ancestors.at(-1) !== this) {
      ancestors.pop();
    }
    if (ancestors.includes(value)) {
      return "[Circular]";
    }
    ancestors.push(value);
    return value;
  };
}
export default {
    name: 'StateView',
    data: () => ({
        regels: useRegelStore(),
        layoutStore: layoutStore(),
    }),
    // mounted() {
    //     this.regels.$subscribe((mutation, state) => {
    //         // import { MutationType } from 'pinia'
    //         mutation.type // 'direct' | 'patch object' | 'patch function'
    //         // same as cartStore.$id
    //         mutation.storeId // 'cart'
    //         // only available with mutation.type === 'patch object'
    //         mutation.payload // patch object passed to cartStore.$patch()

    //         // persist the whole state to the local storage whenever it changes
    //         console.log(JSON.stringify(state))
    //         localStorage.setItem('regelState', state)
    //     })
    // },
    computed: {
        refs() { 
            return JSON.stringify(this.regels.$state, getCircularReplacer(), 2)
        },
        showDrawer: {
            get() {
                return this.layoutStore.debugStateVisible
                // return false
            },
            set(value) {
                this.layoutStore.$patch({ debugStateVisible: value })
            },
        },
        // currentState() {
        //     return JSON.stringify(
        //         {
        //             sourceDocuments: this.regels.selectedNode
        //         }
        //     )
        // },
    },
}
</script>

<style scoped>
.state-view-toggle {
    position: fixed;
    top: 75px;
    right: 12px;
    z-index: 6000;
    transition: left 0.2s ease;
}

.state-view-toggle--open {
    right: 372px;
}

.state-view-drawer :deep(.q-drawer__content) {
    background: #1d1d1d;
}

.state-view-header {
    flex: 0 0 auto;
}

.state-view-content {
    margin: 0;
    font-family: 'Roboto Mono', monospace;
    font-size: 12px;
    line-height: 1.4;
    white-space: pre-wrap;
    word-break: break-word;
}
</style>
