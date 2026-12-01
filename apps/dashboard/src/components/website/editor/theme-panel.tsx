'use client';

import { contrastIssues, FONTS, THEME_PRESETS, type Theme } from '@commerceos/blocks';
import { cn, Label, Select } from '@commerceos/ui';
import { AlertTriangle } from 'lucide-react';

const COLOR_FIELDS: { key: keyof Theme['colors']; label: string }[] = [
  { key: 'background', label: 'Background' },
  { key: 'surface', label: 'Alternate background' },
  { key: 'text', label: 'Text' },
  { key: 'muted', label: 'Secondary text' },
  { key: 'primary', label: 'Buttons and accents' },
  { key: 'primaryText', label: 'Text on buttons' },
  { key: 'border', label: 'Borders' },
];

export function ThemePanel({ theme, onChange }: { theme: Theme; onChange: (t: Theme) => void }) {
  const issues = contrastIssues(theme);
  const set = <K extends keyof Theme>(k: K, v: Theme[K]) => onChange({ ...theme, [k]: v });
  return (
    <div className="grid gap-5">
      <div>
        <p className="mb-2 text-xs font-medium">Presets</p>
        <div className="grid grid-cols-3 gap-1.5">
          {THEME_PRESETS.map((p) => (
            <button key={p.id} type="button" onClick={() => onChange(p.theme)} title={p.name} className="rounded-control border border-border p-1.5 text-left hover:border-input">
              <span className="flex h-6 overflow-hidden rounded" aria-hidden>
                <span className="flex-1" style={{ background: p.theme.colors.background }} />
                <span className="flex-1" style={{ background: p.theme.colors.primary }} />
              </span>
              <span className="mt-1 block text-[11px]">{p.name}</span>
            </button>
          ))}
        </div>
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-xs font-medium">Colors</legend>
        {COLOR_FIELDS.map((c) => (
          <label key={c.key} className="flex items-center gap-2 text-[13px]">
            <input type="color" value={theme.colors[c.key]} onChange={(e) => onChange({ ...theme, colors: { ...theme.colors, [c.key]: e.target.value } })} className="size-7 cursor-pointer rounded border border-border bg-transparent p-0.5" aria-label={c.label} />
            <span className="flex-1">{c.label}</span>
            <span className="font-mono text-xs text-muted-foreground">{theme.colors[c.key]}</span>
          </label>
        ))}
        {issues.length > 0 && (
          <div role="alert" className="mt-1 grid gap-1 rounded-control border border-warning/30 bg-warning-subtle p-2 text-xs text-warning">
            <span className="flex items-center gap-1 font-medium"><AlertTriangle className="size-3.5" /> Hard to read for some visitors</span>
            {issues.map((i) => <span key={i}>{i}</span>)}
          </div>
        )}
      </fieldset>

      {(['heading', 'body'] as const).map((k) => (
        <div key={k} className="grid gap-1.5">
          <Label htmlFor={`font-${k}`} className="text-xs">{k === 'heading' ? 'Heading font' : 'Body font'}</Label>
          <Select id={`font-${k}`} value={theme.fonts[k]} onChange={(e) => onChange({ ...theme, fonts: { ...theme.fonts, [k]: e.target.value as Theme['fonts']['heading'] } })}>
            {FONTS.map((f) => <option key={f.name} value={f.name}>{f.name}</option>)}
          </Select>
        </div>
      ))}

      <Segmented label="Corners" value={theme.radius} onChange={(v) => set('radius', v)} options={[['none', 'Square'], ['sm', 'Subtle'], ['md', 'Rounded'], ['lg', 'Round'], ['full', 'Pill']]} />
      <Segmented label="Buttons" value={theme.buttons} onChange={(v) => set('buttons', v)} options={[['solid', 'Solid'], ['outline', 'Outline']]} />
      <Segmented label="Spacing" value={theme.density} onChange={(v) => set('density', v)} options={[['compact', 'Compact'], ['comfortable', 'Comfortable'], ['spacious', 'Spacious']]} />
    </div>
  );
}

function Segmented<V extends string>({ label, value, onChange, options }: { label: string; value: V; onChange: (v: V) => void; options: [V, string][] }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-medium">{label}</legend>
      <div className="flex flex-wrap gap-1">
        {options.map(([v, l]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
            className={cn('rounded-control border px-2.5 py-1 text-xs', value === v ? 'border-accent bg-accent-subtle text-accent' : 'border-border hover:border-input')}>
            {l}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
