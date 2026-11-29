<script setup lang="ts">
defineProps<{ page: string }>();
</script>

<Callout>
This callout comes from `_included.md`, included by the {{ page }} page.
</Callout>
