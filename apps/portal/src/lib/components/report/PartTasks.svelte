<script lang="ts">
	import type { VisibleTask } from '@avances/core';
	import { formatCount } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import { taskText } from '#lib/task-text.js';

	interface Props {
		tasks: VisibleTask[];
		partTitle: string;
	}

	let { tasks, partTitle }: Props = $props();
</script>

<!-- `<details>` nativo: abre con teclado, anuncia su estado y no necesita JavaScript (FR-011). -->
<details class="mt-1 text-sm">
	<summary
		class="inline-flex min-h-8 cursor-pointer items-center font-semibold text-accent hover:underline"
	>
		{m.report_part_tasks_toggle({ count: tasks.length, countText: formatCount(tasks.length) })}
		<span class="sr-only"> {m.report_part_tasks_toggle_of({ title: partTitle })}</span>
	</summary>
	<ul class="mt-1.5 list-disc space-y-1 pl-5 text-[0.9375rem] text-ink">
		{#each tasks as task, index (index)}
			<li class="wrap-anywhere">
				<span class="font-semibold text-ink-2">
					{task.done ? m.report_task_done() : m.report_task_pending()}
				</span>
				<span aria-hidden="true" class="mx-1 text-muted">·</span>
				<span>{taskText(task.text)}</span>
			</li>
		{/each}
	</ul>
</details>
