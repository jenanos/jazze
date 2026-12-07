
"use client";

import {
    DndContext,
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    DragEndEvent,
} from "@dnd-kit/core";
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    verticalListSortingStrategy,
    useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { MessageSquarePlus } from "lucide-react";
import { useState } from "react";
import { Section } from "../data";
import { getSectionColorClass } from "../utils/sectionColor";

interface TimelineItem {
    id: string; // Unique ID for dnd (e.g. "verse-0", "verse-1")
    sectionId: string;
    /** Applies to this play of the section only, e.g. "2. runde kick og gitar". */
    note?: string;
}

interface TimelineProps {
    items: TimelineItem[]; // The arrangement with unique IDs
    sections: Section[]; // To look up labels
    onReorder: (newItems: TimelineItem[]) => void;
    /** Set or clear the note on one play; omitted when read-only. */
    onNoteChange?: (itemId: string, note: string) => void;
    onSelect?: (videoTime: number) => void; // Placeholder
    disabled?: boolean; // Readonly view: no drag-and-drop
}

function SortableItem(props: {
    id: string;
    sectionId: string;
    label: string;
    note?: string;
    onNoteChange?: (note: string) => void;
    disabled?: boolean;
}) {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: props.id, disabled: props.disabled });
    const [editing, setEditing] = useState(false);

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            className={`flex-shrink-0 rounded-md border border-border text-sm font-medium text-foreground shadow-sm ${isDragging ? "opacity-50 z-50 ring-2 ring-primary" : ""} ${getSectionColorClass(props.label)}`}
        >
            <div className="flex items-center gap-1">
                <div
                    {...attributes}
                    {...listeners}
                    className={`min-w-0 flex-1 px-3 py-2 ${props.disabled ? "cursor-default" : "cursor-grab hover:opacity-90 active:cursor-grabbing"}`}
                >
                    {props.label}
                </div>
                {props.onNoteChange && !editing && (
                    <button
                        type="button"
                        onClick={() => setEditing(true)}
                        className="mr-1 rounded p-1 text-muted-foreground hover:bg-background/60 hover:text-foreground"
                        title={props.note ? "Endre merknad" : "Legg til merknad for denne gjennomspillingen"}
                        aria-label="Merknad"
                    >
                        <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden />
                    </button>
                )}
            </div>
            {editing && props.onNoteChange ? (
                <input
                    autoFocus
                    defaultValue={props.note ?? ""}
                    maxLength={200}
                    placeholder="f.eks. 2. runde kick og gitar"
                    className="mx-2 mb-2 w-[calc(100%-1rem)] rounded border border-input bg-card px-2 py-1 text-xs font-normal text-foreground focus:border-primary focus:outline-none"
                    onPointerDown={(event) => event.stopPropagation()}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") event.currentTarget.blur();
                        if (event.key === "Escape") setEditing(false);
                    }}
                    onBlur={(event) => {
                        props.onNoteChange?.(event.currentTarget.value.trim());
                        setEditing(false);
                    }}
                />
            ) : props.note ? (
                <div className="px-3 pb-2 -mt-1 text-xs font-normal italic text-muted-foreground">
                    {props.note}
                </div>
            ) : null}
        </div>
    );
}

export function Timeline({ items, sections, onReorder, onNoteChange, disabled }: TimelineProps) {
    const sensors = useSensors(
        useSensor(PointerSensor),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        })
    );

    function handleDragEnd(event: DragEndEvent) {
        const { active, over } = event;

        if (over && active.id !== over.id) {
            const oldIndex = items.findIndex((item) => item.id === active.id);
            const newIndex = items.findIndex((item) => item.id === over.id);

            onReorder(arrayMove(items, oldIndex, newIndex));
        }
    }

    // Helper to find label (with optional description)
    const getLabel = (sectionId: string) => {
        const section = sections.find((s) => s.id === sectionId);
        if (!section) return sectionId;
        return section.description ? `${section.label} ${section.description}` : section.label;
    };

    return (
        <div className="flex flex-col h-full overflow-hidden rounded-lg border border-border bg-muted">
            <div className="flex-none p-4 border-b border-border">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Arrangement
                </h3>
                <div className="mt-1 text-xs text-muted-foreground">
                    {disabled
                        ? "Skrivebeskyttet visning."
                        : "Dra og slipp for å endre rekkefølge."}
                </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2">
                <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleDragEnd}
                >
                    <SortableContext
                        items={items.map((i) => i.id)}
                        strategy={verticalListSortingStrategy}
                    >
                        <div className="flex flex-col gap-2">
                            {items.map((item) => (
                                <SortableItem
                                    key={item.id}
                                    id={item.id}
                                    sectionId={item.sectionId}
                                    label={getLabel(item.sectionId)}
                                    note={item.note}
                                    onNoteChange={
                                        onNoteChange
                                            ? (note) => onNoteChange(item.id, note)
                                            : undefined
                                    }
                                    disabled={disabled}
                                />
                            ))}
                        </div>
                    </SortableContext>
                </DndContext>
            </div>
        </div>
    );
}
