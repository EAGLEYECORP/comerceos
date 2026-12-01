import type { z } from 'zod';
import { defaultsFor, type FieldDef, objectSchema } from './fields';
import type { BlockDefinition } from './types';

export function defineBlock<P>(def: Omit<BlockDefinition<P>, 'schema' | 'defaults'>): BlockDefinition<P> {
  return { ...def, schema: objectSchema(def.fields) as unknown as z.ZodType<P>, defaults: defaultsFor(def.fields) as P };
}

// Option lists shared by several blocks
export const ALIGN = [{ value: 'left', label: 'Left' }, { value: 'center', label: 'Center' }] as const;
export const SIDE = [{ value: 'left', label: 'Image left' }, { value: 'right', label: 'Image right' }] as const;
export const COLUMNS = [{ value: '2', label: '2' }, { value: '3', label: '3' }, { value: '4', label: '4' }] as const;
export const headingField = (d = ''): FieldDef => ({ key: 'heading', label: 'Heading', type: 'text', default: d, inline: true });
export const subheadingField = (d = ''): FieldDef => ({ key: 'subheading', label: 'Subheading', type: 'textarea', default: d, inline: true, rows: 2 });
export const GRID = { '2': 'sm:grid-cols-2', '3': 'sm:grid-cols-2 lg:grid-cols-3', '4': 'sm:grid-cols-2 lg:grid-cols-4' } as const;
