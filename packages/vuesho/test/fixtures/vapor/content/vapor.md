---
title: Vapor Markdown
---

<script setup vapor>
import { ref } from "vue";
import VaporBox from "../src/VaporBox.vue";

const count = ref(0);
const none = null;
</script>

A Markdown page in Vapor mode.

<button id="md-button" type="button" @click="count++">Clicked {{ count }} times</button>

<VaporBox title="A box in Markdown" @bump="count += 10">

The slot of the box, with a link to [the counter](/counter).

</VaporBox>

<component :is="none">

Nothing renders.

</component>
