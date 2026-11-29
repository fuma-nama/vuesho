<script setup lang="ts">
import { shallowRef } from "vue";
import { usePage } from "vuesho/client";

// An ordinary component. It reads the page, and renders nothing on a page without the field of the plugin.
const page = usePage();
const sent = shallowRef(false);

async function send(opinion: "good" | "bad") {
  const { feedback } = page.value.pageData;
  if (!feedback) return;
  await fetch(feedback.action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: page.value.url, opinion }),
  });
  sent.value = true;
}
</script>

<template>
  <form v-if="page.pageData.feedback" data-feedback @submit.prevent>
    <p v-if="sent">Thank you for your feedback.</p>
    <template v-else>
      <p>Was this page helpful?</p>
      <button type="button" @click="send('good')">Good</button>
      <button type="button" @click="send('bad')">Bad</button>
    </template>
  </form>
</template>
