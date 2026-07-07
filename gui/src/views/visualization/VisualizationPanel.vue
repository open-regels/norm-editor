<!-- shows the actual visualization: the overall node-link graph of acts, and the detailed tree-view of a frame -->
<template>
    <div class="col relative" style="height: 100vh;">
        <NodeLinkDiagram v-if="network" :nodes="nodes" :links="links" @delete="deleteNode"/>
        <div v-if="selectedNode" class="overlay no-pointer-events">
            <FrameDetailsTreePlot :frame="selectedNode.frame"/>
        </div>
    </div>
</template>

<script>
import NodeLinkDiagram from "../../components/NodeLinkDiagram.vue";
import {Network} from "../../model/viz/network.js" // class for storing data on nodes and links
import FrameDetailsTreePlot from "../../components/FrameDetailsTreePlot.vue";
import { useRegelStore } from "../../stores/regel.js";

export default {
    data: () => ({
        store: useRegelStore(),
        nodes: [], //reactive,
        links: [], //reactive
    }),
    components: {
        NodeLinkDiagram,
        FrameDetailsTreePlot
    },
    created() {
        if(!this.store.network){
          console.log("Creating network from frames in VP", new Network(this.frames))
          this.store.setNetwork(new Network(this.frames));
          console.log("this.store.network:", this.store.network)
          this.store.network.simulated = false;
        }
        // this.store.network = new Network(this.frames)
        this.nodes = this.network.nodes
        this.links = this.network.links

    },
    computed: {
        frames() {
            return this.store.frames;
        },

        selectedNode() {
            return this.store.selectedNode
        },
        frameBeingEdited() {
            return this.store.frameBeingEdited
        },
        network() {
            return this.store.network
        },
        nodesInNetwork() {
            return this.store.network ? this.store.network.nodes : []
        }
    },
    methods: {
        deleteNode(node) {
            console.log("DELETE node", node)
            this.network.deleteNode(node.frame)
        }
    },
    watch: {
        nodesInNetwork() {
            console.log("nodesInNetwork changed")
            this.nodes = this.network.nodes
            this.links = this.network.links
        },
        network() {
            console.log("network changed")
        },
        nodes() {
            console.log("VP nodes changed", this.nodes)
        },
        frames(){
          console.log("Frames changed in VP:", this.frames)
          this.store.setNetwork(new Network(this.frames));
          // this.store.network = new Network(this.frames)
          this.nodes = this.network.nodes
          this.links = this.network.links
        }

    }
}
</script>

<style>
.relative {
    position:relative;
}
.overlay {
    position:absolute;
    top:10px;
    bottom:10px;
    right: 10px;
    width: 400px;
}
</style>