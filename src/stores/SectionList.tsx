import { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import ArrowDownwardRounded from '@mui/icons-material/ArrowDownwardRounded';
import ArrowUpwardRounded from '@mui/icons-material/ArrowUpwardRounded';
import DragIndicatorRounded from '@mui/icons-material/DragIndicatorRounded';
import EditRounded from '@mui/icons-material/EditRounded';
import { useTexts } from '../i18n/context';
import type { Section } from './types';
import { useDragReorder } from './useDragReorder';

interface SectionListProps {
  /** What the list is called. */
  readonly label: string;
  readonly sections: readonly Section[];
  /** Puts a section before another one, or at the end; `before` says which, from the order there is by then. */
  readonly onMove: (sectionId: string, before: (ids: readonly string[]) => string | undefined) => Promise<unknown>;
  /** Without it there is no button for that. */
  readonly onEdit?: (section: Section) => void;
}

/** Sections in walking order, all of a store or those of one aisle; each can be dragged by its handle or moved with its arrows. */
export function SectionList({ label, sections, onMove, onEdit }: SectionListProps) {
  const { t } = useTexts();
  const ids = useMemo(() => sections.map((section) => section.id), [sections]);
  /** The section moved last, whose new place is read out. */
  const [movedId, setMovedId] = useState<string | null>(null);
  const move = (id: string, before: (ids: readonly string[]) => string | undefined): Promise<unknown> => {
    setMovedId(id);
    return onMove(id, before);
  };
  const { listRef, handleProps, rowStyle, draggedId } = useDragReorder(ids, (id, beforeId) => move(id, () => beforeId));
  const movedIndex = movedId === null ? -1 : ids.indexOf(movedId);

  const arrow = (section: Section, index: number, direction: 'up' | 'down') => {
    const atEnd = direction === 'up' ? index === 0 : index === ids.length - 1;
    return (
      <IconButton
        aria-label={t(direction === 'up' ? 'stores.section.up' : 'stores.section.down', { name: section.name })}
        // Not `disabled`: the button would lose the keyboard focus when the section arrives at the end.
        aria-disabled={atEnd}
        onClick={() => {
          if (!atEnd) {
            void move(section.id, (now) => {
              const from = now.indexOf(section.id);
              return direction === 'up' ? now[Math.max(0, from - 1)] : now[from + 2];
            });
          }
        }}
        sx={atEnd ? { opacity: 0.35 } : undefined}
      >
        {direction === 'up' ? <ArrowUpwardRounded /> : <ArrowDownwardRounded />}
      </IconButton>
    );
  };

  return (
    <>
      <List component="ol" ref={listRef} aria-label={label} disablePadding>
        {sections.map((section, index) => (
          <ListItem
            key={section.id}
            disableGutters
            divider
            style={rowStyle(section.id)}
            sx={section.id === draggedId ? { bgcolor: 'background.paper', boxShadow: 4 } : undefined}
          >
            <Box
              aria-hidden
              data-testid={`drag-${section.name}`}
              {...handleProps(section.id)}
              // Without `touchAction: none` a finger on the handle would scroll the page.
              sx={{ display: 'flex', p: 1, mr: 0.5, color: 'text.secondary', cursor: 'grab', touchAction: 'none', userSelect: 'none' }}
            >
              <DragIndicatorRounded />
            </Box>
            <ListItemText primary={section.name} sx={{ overflowWrap: 'anywhere' }} />
            {arrow(section, index, 'up')}
            {arrow(section, index, 'down')}
            {onEdit !== undefined && (
              <IconButton aria-label={t('list.edit', { name: section.name })} onClick={() => onEdit(section)}>
                <EditRounded />
              </IconButton>
            )}
          </ListItem>
        ))}
      </List>
      <Box
        role="status"
        sx={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }}
      >
        {movedIndex >= 0 && t('stores.section.moved', { name: sections[movedIndex].name, position: movedIndex + 1, total: ids.length })}
      </Box>
    </>
  );
}
