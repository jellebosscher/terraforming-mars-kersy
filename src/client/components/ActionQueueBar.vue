<template>
  <div v-if="queue.length > 0" class="action-queue-bar">
    <span class="action-queue-bar__label">Queued actions:</span>
    <div v-for="(action, idx) in queue" :key="idx" class="action-queue-bar__item">
      <span class="action-queue-bar__num">{{ idx + 1 }}</span>
      <span class="action-queue-bar__text">
        <template v-if="action.type === 'cardAction'">
          <span>Action from card</span>
          <span class="action-queue-bar__detail">{{ $t(action.cardName) }}</span>
        </template>
        <template v-else-if="action.type === 'sellPatents'">
          <span>Sell patents</span>
          <span class="action-queue-bar__detail">{{ action.cardNames.length }} card(s)</span>
        </template>
        <template v-else-if="action.type === 'sendDelegate'">
          <span>Send delegate</span>
          <span class="action-queue-bar__detail">{{ action.partyName }}</span>
        </template>
        <template v-else-if="action.type === 'fundAward'">
          <span>Fund award</span>
          <span class="action-queue-bar__detail">{{ action.awardName }}</span>
        </template>
        <template v-else-if="action.type === 'standardProject'">
          <span>Standard project</span>
          <span class="action-queue-bar__detail">{{ action.cardName }}</span>
        </template>
        <template v-else-if="action.type === 'trade'">
          <span>Trade with colony</span>
          <span class="action-queue-bar__detail">{{ action.colonyName }} ({{ action.payment }})</span>
        </template>
        <template v-else>{{ label(action) }}</template>
      </span>
      <span class="action-queue-bar__remove" @click="removeAt(idx)">✕</span>
    </div>
  </div>
</template>

<script lang="ts">
import {defineComponent} from '@/client/vue3-compat';
import {PlayerViewModel} from '@/common/models/PlayerModel';
import {ActionQueue, QueuedAction, queueState} from '@/client/utils/ActionQueue';

export default defineComponent({
  name: 'ActionQueueBar',
  props: {
    playerView: {
      type: Object as () => PlayerViewModel,
      required: true,
    },
  },
  created() {
    ActionQueue.load(this.playerView.id);
  },
  computed: {
    queue(): QueuedAction[] {
      return queueState.items;
    },
  },
  methods: {
    label(action: QueuedAction): string {
      return ActionQueue.label(action);
    },
    removeAt(idx: number): void {
      ActionQueue.removeAt(this.playerView.id, idx);
    },
  },
});
</script>
