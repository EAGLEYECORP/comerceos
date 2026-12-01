'use client';

import { BLOCKS_BY_TYPE, type Section } from '@commerceos/blocks';
import { cn } from '@commerceos/ui';
import { closestCenter, DndContext, type DragEndEvent, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';

function summary(s: Section) {
  const p = s.props as Record<string, unknown>;
  const text = [p.heading, p.text, p.eyebrow].find((v) => typeof v === 'string' && v.trim());
  return typeof text === 'string' ? text : '';
}

function Row({ section, selected, onSelect }: { section: Section; selected: boolean; onSelect: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: section.id });
  const def = BLOCKS_BY_TYPE[section.type];
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn('flex items-center gap-1 rounded-control border bg-surface-raised', selected ? 'border-accent ring-1 ring-accent' : 'border-border', isDragging && 'z-10 opacity-80 shadow-lg')}
    >
      <button type="button" className="cursor-grab touch-none px-1.5 py-2.5 text-muted-foreground hover:text-foreground active:cursor-grabbing" aria-label={`Reorder ${def?.name ?? section.type}`} {...attributes} {...listeners}>
        <GripVertical className="size-4" />
      </button>
      <button type="button" onClick={onSelect} className="min-w-0 flex-1 py-2 pr-2 text-left" aria-current={selected ? 'true' : undefined}>
        <span className="block truncate text-[13px] font-medium">{def?.name ?? section.type}</span>
        {summary(section) && <span className="block truncate text-xs text-muted-foreground">{summary(section)}</span>}
      </button>
    </li>
  );
}

export function SectionList({ sections, selectedId, onSelect, onReorder }: { sections: Section[]; selectedId: string | null; onSelect: (id: string) => void; onReorder: (next: Section[]) => void }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = sections.findIndex((s) => s.id === e.active.id);
    const to = sections.findIndex((s) => s.id === e.over!.id);
    onReorder(arrayMove(sections, from, to));
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={sections.map((s) => s.id)} strategy={verticalListSortingStrategy}>
        <ul className="grid gap-1.5" aria-label="Sections">
          {sections.map((s) => <Row key={s.id} section={s} selected={s.id === selectedId} onSelect={() => onSelect(s.id)} />)}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
